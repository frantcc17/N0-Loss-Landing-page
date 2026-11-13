//! LeaguePool tests (SPEC.md, "Tests obligatorios").
extern crate std;

use super::*;
use crate::test_fixture::{LEAVES, ROOT};
use soroban_sdk::{
    testutils::{storage::Persistent as _, Address as _, Ledger as _},
    token::{StellarAssetClient, TokenClient},
    vec, Address, Bytes, BytesN, Env, Vec,
};
use stellar_contract_utils::crypto::{merkle::Verifier, sha256::Sha256};

const UNIT: i128 = 10_000_000; // 1 nEUR
const EPOCH: u64 = 101; // cohort 1, day 1
const EXPIRES: u64 = 1_000_000;

/// Contract errors as the generated try_ functions report them.
fn err(e: PoolError) -> soroban_sdk::Error {
    e.into()
}

struct Setup<'a> {
    env: Env,
    pool: LeaguePoolClient<'a>,
    token: TokenClient<'a>,
    funder: Address,
}

fn setup<'a>() -> Setup<'a> {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let issuer = Address::generate(&env);
    let asset = env.register_stellar_asset_contract_v2(issuer).address();
    let pool_id = env.register(LeaguePool, (admin, asset.clone()));
    let funder = Address::generate(&env);
    StellarAssetClient::new(&env, &asset).mint(&funder, &(1_000_000 * UNIT));
    Setup { pool: LeaguePoolClient::new(&env, &pool_id), token: TokenClient::new(&env, &asset), funder, env }
}

fn pair(env: &Env, a: &BytesN<32>, b: &BytesN<32>) -> BytesN<32> {
    let (lo, hi) = if a > b { (b, a) } else { (a, b) };
    let mut data = Bytes::from_array(env, &lo.to_array());
    data.extend_from_array(&hi.to_array());
    env.crypto().sha256(&data).to_bytes()
}

/// Two prizes (30 and 70 nEUR) to contract addresses: returns the leaves and the root.
fn two_prizes(env: &Env) -> (Leaf, Leaf, BytesN<32>) {
    let a = Leaf { index: 0, account: Address::generate(env), amount: 30 * UNIT };
    let b = Leaf { index: 1, account: Address::generate(env), amount: 70 * UNIT };
    let root = pair(env, &leaf_hash(env, &a), &leaf_hash(env, &b));
    (a, b, root)
}

fn claim(s: &Setup, epoch: u64, leaf: &Leaf, proof: Vec<BytesN<32>>) -> Result<(), soroban_sdk::Error> {
    match s.pool.try_claim(&epoch, &leaf.index, &leaf.account, &leaf.amount, &proof) {
        Ok(_) => Ok(()),
        Err(Ok(error)) => Err(error),
        Err(Err(error)) => panic!("unexpected host error {error:?}"),
    }
}

#[test]
fn a_valid_prize_is_claimed_once_and_the_second_attempt_fails() {
    let s = setup();
    let (a, b, root) = two_prizes(&s.env);
    s.pool.fund(&s.funder, &EPOCH, &(100 * UNIT));
    s.pool.publish_root(&EPOCH, &root, &(100 * UNIT), &EXPIRES);

    let proof_a = vec![&s.env, leaf_hash(&s.env, &b)];
    assert_eq!(claim(&s, EPOCH, &a, proof_a.clone()), Ok(()));
    assert_eq!(s.token.balance(&a.account), 30 * UNIT);
    assert!(s.pool.is_claimed(&EPOCH, &0));
    assert!(!s.pool.is_claimed(&EPOCH, &1));
    assert_eq!(claim(&s, EPOCH, &a, proof_a), Err(err(PoolError::AlreadyClaimed)));
    assert_eq!(s.token.balance(&a.account), 30 * UNIT);
    assert_eq!(s.pool.epoch_info(&EPOCH).claimed, 30 * UNIT);
}

#[test]
fn anyone_can_claim_but_the_money_goes_to_the_account() {
    let s = setup();
    let (a, b, root) = two_prizes(&s.env);
    s.pool.fund(&s.funder, &EPOCH, &(100 * UNIT));
    s.pool.publish_root(&EPOCH, &root, &(100 * UNIT), &EXPIRES);
    s.env.set_auths(&[]); // claim needs no signature
    assert_eq!(claim(&s, EPOCH, &b, vec![&s.env, leaf_hash(&s.env, &a)]), Ok(()));
    assert_eq!(s.token.balance(&b.account), 70 * UNIT);
}

#[test]
fn wrong_proof_altered_amount_wrong_account_or_expired_epoch_fail() {
    let s = setup();
    let (a, b, root) = two_prizes(&s.env);
    s.pool.fund(&s.funder, &EPOCH, &(100 * UNIT));
    s.pool.publish_root(&EPOCH, &root, &(100 * UNIT), &EXPIRES);
    let good = vec![&s.env, leaf_hash(&s.env, &b)];

    assert_eq!(claim(&s, EPOCH, &a, vec![&s.env, BytesN::from_array(&s.env, &[7; 32])]), Err(err(PoolError::InvalidProof)));
    assert_eq!(claim(&s, EPOCH, &a, Vec::new(&s.env)), Err(err(PoolError::InvalidProof)));
    assert_eq!(claim(&s, EPOCH, &Leaf { amount: 31 * UNIT, ..a.clone() }, good.clone()), Err(err(PoolError::InvalidProof)));
    assert_eq!(claim(&s, EPOCH, &Leaf { account: Address::generate(&s.env), ..a.clone() }, good.clone()), Err(err(PoolError::InvalidProof)));
    assert_eq!(claim(&s, EPOCH, &Leaf { index: 1, ..a.clone() }, good.clone()), Err(err(PoolError::InvalidProof)));
    assert_eq!(claim(&s, EPOCH, &Leaf { amount: 0, ..a.clone() }, good.clone()), Err(err(PoolError::InvalidProof)));

    s.env.ledger().set_timestamp(EXPIRES + 1);
    assert_eq!(claim(&s, EPOCH, &a, good), Err(err(PoolError::Expired)));
    assert_eq!(s.token.balance(&a.account), 0);
}

#[test]
fn claims_need_a_published_root() {
    let s = setup();
    let (a, b, _) = two_prizes(&s.env);
    s.pool.fund(&s.funder, &EPOCH, &(100 * UNIT));
    assert_eq!(claim(&s, EPOCH, &a, vec![&s.env, leaf_hash(&s.env, &b)]), Err(err(PoolError::NoRoot)));
}

#[test]
fn publish_root_fails_if_the_epoch_is_not_funded_and_works_only_once() {
    let s = setup();
    let (_, _, root) = two_prizes(&s.env);
    assert_eq!(s.pool.try_publish_root(&EPOCH, &root, &(100 * UNIT), &EXPIRES), Err(Ok(err(PoolError::NotFunded))));
    s.pool.fund(&s.funder, &EPOCH, &(99 * UNIT));
    assert_eq!(s.pool.try_publish_root(&EPOCH, &root, &(100 * UNIT), &EXPIRES), Err(Ok(err(PoolError::NotFunded))));
    s.pool.fund(&s.funder, &EPOCH, &UNIT);
    assert_eq!(s.pool.try_publish_root(&EPOCH, &root, &-1, &EXPIRES), Err(Ok(err(PoolError::InvalidAmount))));
    s.pool.publish_root(&EPOCH, &root, &(100 * UNIT), &EXPIRES);
    assert_eq!(s.pool.try_publish_root(&EPOCH, &root, &(100 * UNIT), &EXPIRES), Err(Ok(err(PoolError::RootAlreadyPublished))));
    let info = s.pool.epoch_info(&EPOCH);
    assert_eq!(info, EpochInfo { root: Some(root), total: 100 * UNIT, funded: 100 * UNIT, claimed: 0, expires_at: EXPIRES });
}

#[test]
fn what_is_claimed_never_exceeds_the_total() {
    let s = setup();
    // The tree holds 30 + 70 but the admin published a total of 50: the second claim must fail.
    let (a, b, root) = two_prizes(&s.env);
    s.pool.fund(&s.funder, &EPOCH, &(100 * UNIT));
    s.pool.publish_root(&EPOCH, &root, &(50 * UNIT), &EXPIRES);
    assert_eq!(claim(&s, EPOCH, &a, vec![&s.env, leaf_hash(&s.env, &b)]), Ok(()));
    assert_eq!(claim(&s, EPOCH, &b, vec![&s.env, leaf_hash(&s.env, &a)]), Err(err(PoolError::ExceedsTotal)));
    assert_eq!(s.pool.epoch_info(&EPOCH).claimed, 30 * UNIT);
}

#[test]
fn fund_rejects_non_positive_amounts_and_needs_the_funder_signature() {
    let s = setup();
    assert_eq!(s.pool.try_fund(&s.funder, &EPOCH, &0), Err(Ok(err(PoolError::InvalidAmount))));
    s.pool.fund(&s.funder, &EPOCH, &(5 * UNIT));
    let auths = s.env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, s.funder);
    assert_eq!(s.token.balance(&s.pool.address), 5 * UNIT);
    s.env.set_auths(&[]);
    assert!(s.pool.try_fund(&s.funder, &EPOCH, &UNIT).is_err());
}

#[test]
fn sweep_moves_the_unclaimed_rest_only_after_expiry() {
    let s = setup();
    let (a, b, root) = two_prizes(&s.env);
    s.pool.fund(&s.funder, &EPOCH, &(100 * UNIT));
    assert_eq!(s.pool.try_sweep_expired(&EPOCH, &102), Err(Ok(err(PoolError::NotExpired))));
    s.pool.publish_root(&EPOCH, &root, &(100 * UNIT), &EXPIRES);
    assert_eq!(claim(&s, EPOCH, &a, vec![&s.env, leaf_hash(&s.env, &b)]), Ok(()));
    assert_eq!(s.pool.try_sweep_expired(&EPOCH, &102), Err(Ok(err(PoolError::NotExpired))));
    s.env.ledger().set_timestamp(EXPIRES + 1);
    s.pool.sweep_expired(&EPOCH, &102);
    assert_eq!(s.pool.epoch_info(&EPOCH).funded, 30 * UNIT);
    assert_eq!(s.pool.epoch_info(&102).funded, 70 * UNIT);
}

#[test]
fn only_the_admin_publishes_roots_and_sweeps() {
    let s = setup();
    let (_, _, root) = two_prizes(&s.env);
    s.pool.fund(&s.funder, &EPOCH, &(100 * UNIT));
    s.env.set_auths(&[]);
    assert!(s.pool.try_publish_root(&EPOCH, &root, &(100 * UNIT), &EXPIRES).is_err());
    assert!(s.pool.try_sweep_expired(&EPOCH, &102).is_err());
}

#[test]
fn persistent_entries_extend_their_ttl_when_written() {
    let s = setup();
    let ttl = |key: &DataKey| s.env.as_contract(&s.pool.address, || s.env.storage().persistent().get_ttl(key));
    let (a, b, root) = two_prizes(&s.env);
    s.pool.fund(&s.funder, &EPOCH, &(100 * UNIT));
    assert_eq!(ttl(&DataKey::Epoch(EPOCH)), TTL_EXTEND_TO);
    s.pool.publish_root(&EPOCH, &root, &(100 * UNIT), &EXPIRES);
    assert_eq!(claim(&s, EPOCH, &a, vec![&s.env, leaf_hash(&s.env, &b)]), Ok(()));
    assert_eq!(ttl(&DataKey::Claimed(EPOCH, 0)), TTL_EXTEND_TO);

    // After more than a day of ledgers, the next write brings an entry back to the full TTL.
    let (_, _, other_root) = two_prizes(&s.env);
    s.pool.fund(&s.funder, &102, &(100 * UNIT));
    let elapsed = 20_000;
    s.env.ledger().with_mut(|l| l.sequence_number += elapsed);
    assert_eq!(ttl(&DataKey::Epoch(102)), TTL_EXTEND_TO - elapsed);
    s.pool.publish_root(&102, &other_root, &(100 * UNIT), &EXPIRES);
    assert_eq!(ttl(&DataKey::Epoch(102)), TTL_EXTEND_TO);
    assert_eq!(ttl(&DataKey::Epoch(EPOCH)), TTL_EXTEND_TO - elapsed);
}

/// SPEC.md: "Árbol construido en TypeScript verificado en Rust". The fixture is written by
/// packages/merkle; the leaf hashes must match byte for byte and every proof must verify.
#[test]
fn a_tree_built_in_typescript_verifies_in_rust() {
    let s = setup();
    let env = &s.env;
    let root = BytesN::from_array(env, &ROOT);
    let proof_of = |siblings: &[[u8; 32]]| {
        let mut proof = Vec::new(env);
        for sibling in siblings {
            proof.push_back(BytesN::from_array(env, sibling));
        }
        proof
    };
    let mut total: i128 = 0;
    for fixture in LEAVES {
        let leaf = Leaf { index: fixture.index, account: Address::from_str(env, fixture.account), amount: fixture.amount };
        let hash = leaf_hash(env, &leaf);
        assert_eq!(hash.to_array(), fixture.hash, "leaf {} encodes differently", fixture.index);
        assert!(Verifier::<Sha256>::verify(env, proof_of(fixture.proof), root.clone(), hash), "proof {} fails", fixture.index);
        total += fixture.amount;
    }

    // And the contract pays the leaf held by a contract address against that root.
    StellarAssetClient::new(env, &s.token.address).mint(&s.funder, &total);
    s.pool.fund(&s.funder, &EPOCH, &total);
    s.pool.publish_root(&EPOCH, &root, &total, &EXPIRES);
    let fixture = LEAVES.iter().find(|l| l.account.starts_with('C')).expect("a contract-address leaf");
    let leaf = Leaf { index: fixture.index, account: Address::from_str(env, fixture.account), amount: fixture.amount };
    assert_eq!(claim(&s, EPOCH, &leaf, proof_of(fixture.proof)), Ok(()));
    assert_eq!(s.token.balance(&leaf.account), fixture.amount);
}
