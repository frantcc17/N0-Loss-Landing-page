//! DemoVault tests (SPEC.md, "Tests obligatorios"), against the real LeaguePool.
extern crate std;

use super::*;
use league_pool::{LeaguePool, LeaguePoolClient as PoolClient};
use soroban_sdk::{
    testutils::{storage::Instance as _, storage::Persistent as _, Address as _, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    Address, Env, IntoVal,
};

const UNIT: i128 = 10_000_000; // 1 nEUR
const CAP_ACCOUNT: i128 = 1_000 * UNIT;
const CAP_TOTAL: i128 = 750_000 * UNIT;
const EPOCH: u64 = 101;

/// Contract errors as the generated try_ functions report them.
fn err(e: VaultError) -> soroban_sdk::Error {
    e.into()
}

struct Setup<'a> {
    env: Env,
    vault: DemoVaultClient<'a>,
    pool: PoolClient<'a>,
    token: TokenClient<'a>,
    minter: StellarAssetClient<'a>,
    admin: Address,
    treasury: Address,
}

/// Vault with the demo split (30% pool, 10% treasury) and the keeper's 1 nEUR seed deposit.
fn setup<'a>() -> Setup<'a> {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let treasury = Address::generate(&env);
    let asset = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
    let pool_id = env.register(LeaguePool, (admin.clone(), asset.clone()));
    let vault_id = env.register(DemoVault, (admin.clone(), asset.clone(), pool_id.clone(), treasury.clone(), 3_000u32, 1_000u32, CAP_ACCOUNT, CAP_TOTAL));
    let s = Setup {
        vault: DemoVaultClient::new(&env, &vault_id),
        pool: PoolClient::new(&env, &pool_id),
        token: TokenClient::new(&env, &asset),
        minter: StellarAssetClient::new(&env, &asset),
        admin,
        treasury,
        env,
    };
    let keeper = s.user(UNIT);
    s.vault.deposit(&keeper, &UNIT);
    s
}

impl Setup<'_> {
    fn user(&self, balance: i128) -> Address {
        let user = Address::generate(&self.env);
        self.minter.mint(&user, &balance);
        user
    }

    /// Yield arriving at the vault: anything sent to it counts in the next report.
    fn earn(&self, amount: i128) {
        self.minter.mint(&self.vault.address, &amount);
    }

    /// Balance held by the vault never falls below what it accounts for.
    fn assert_solvent(&self) {
        assert!(self.token.balance(&self.vault.address) >= self.vault.total_assets());
    }
}

#[test]
fn deposit_and_withdraw_return_the_same_except_rounding_in_favour_of_the_vault() {
    let s = setup();
    let alice = s.user(2_000 * UNIT);

    // At the initial price the round trip is exact.
    let shares = s.vault.deposit(&alice, &(100 * UNIT));
    assert_eq!(shares, 100 * UNIT);
    assert_eq!(s.vault.withdraw(&alice, &shares), 100 * UNIT);
    assert_eq!(s.token.balance(&alice), 2_000 * UNIT);

    // At an awkward share price, every round trip returns at most what went in.
    s.earn(UNIT / 3);
    s.vault.report_yield(&EPOCH);
    assert!(s.vault.share_price() > PRICE_SCALE);
    // Too little to buy a single share is rejected instead of taken.
    assert_eq!(s.vault.try_deposit(&alice, &1), Err(Ok(err(VaultError::ZeroShares))));
    for amount in [7, 333_3333333, 999 * UNIT + 1] {
        let before = s.token.balance(&alice);
        let shares = s.vault.deposit(&alice, &amount);
        let back = s.vault.withdraw(&alice, &shares);
        assert!(back <= amount, "{amount} in, {back} out");
        assert!(amount - back <= 2, "{amount} in, {back} out: more than rounding");
        assert_eq!(s.token.balance(&alice), before - amount + back);
        s.assert_solvent();
    }
    assert_eq!(s.vault.shares_of(&alice), 0);
}

#[test]
fn rejects_more_than_1000_neur_per_account() {
    let s = setup();
    let alice = s.user(2_000 * UNIT);
    s.vault.deposit(&alice, &(600 * UNIT));
    s.vault.deposit(&alice, &(400 * UNIT));
    assert_eq!(s.vault.value_of(&alice), CAP_ACCOUNT);
    assert_eq!(s.vault.try_deposit(&alice, &1), Err(Ok(err(VaultError::AccountCapExceeded))));
    let bob = s.user(2_000 * UNIT);
    assert_eq!(s.vault.try_deposit(&bob, &(CAP_ACCOUNT + 1)), Err(Ok(err(VaultError::AccountCapExceeded))));
    // After withdrawing, there is room again.
    s.vault.withdraw(&alice, &(100 * UNIT));
    s.vault.deposit(&alice, &(100 * UNIT));
}

#[test]
fn rejects_more_than_750000_neur_in_total() {
    let s = setup();
    // The seed holds 1 nEUR: 749 full accounts and one of 999 nEUR fill the vault exactly.
    for _ in 0..749 {
        let user = s.user(CAP_ACCOUNT);
        s.vault.deposit(&user, &CAP_ACCOUNT);
    }
    let last = s.user(CAP_ACCOUNT);
    s.vault.deposit(&last, &(999 * UNIT));
    assert_eq!(s.vault.total_assets(), CAP_TOTAL);
    let late = s.user(CAP_ACCOUNT);
    assert_eq!(s.vault.try_deposit(&late, &1), Err(Ok(err(VaultError::TotalCapExceeded))));
    assert_eq!(s.vault.try_deposit(&last, &1), Err(Ok(err(VaultError::TotalCapExceeded))));
}

#[test]
fn a_gain_of_100_sends_30_to_the_pool_10_to_the_treasury_and_60_raise_the_share_price() {
    let s = setup();
    let alice = s.user(999 * UNIT);
    s.vault.deposit(&alice, &(999 * UNIT)); // 1,000 nEUR with the seed
    s.earn(100 * UNIT);

    // Only the admin signs: the vault authorises LeaguePool to move its 30 itself.
    s.env.mock_auths(&[MockAuth {
        address: &s.admin,
        invoke: &MockAuthInvoke { contract: &s.vault.address, fn_name: "report_yield", args: (EPOCH,).into_val(&s.env), sub_invokes: &[] },
    }]);
    assert_eq!(s.vault.report_yield(&EPOCH), (60 * UNIT, 30 * UNIT, 10 * UNIT));

    assert_eq!(s.token.balance(&s.pool.address), 30 * UNIT);
    assert_eq!(s.pool.epoch_info(&EPOCH).funded, 30 * UNIT);
    assert_eq!(s.token.balance(&s.treasury), 10 * UNIT);
    assert_eq!(s.vault.total_assets(), 1_060 * UNIT);
    assert_eq!(s.vault.share_price(), 10_600_000);
    assert_eq!(s.vault.high_water_price(), 10_600_000);
    assert_eq!(s.vault.value_of(&alice), 999 * UNIT * 106 / 100);
    s.assert_solvent();

    // Nothing new: nothing to split.
    s.env.mock_all_auths();
    assert_eq!(s.vault.report_yield(&(EPOCH + 1)), (0, 0, 0));
}

#[test]
fn set_split_rejects_any_split_that_leaves_the_saver_below_60_percent() {
    let s = setup();
    for (pool_bps, treasury_bps) in [(3_000, 1_001), (4_001, 0), (0, 4_001), (5_000, 5_000), (10_001, 0), (u32::MAX, 1), (u32::MAX, u32::MAX)] {
        assert_eq!(s.vault.try_set_split(&pool_bps, &treasury_bps), Err(Ok(err(VaultError::InvalidSplit))), "{pool_bps}/{treasury_bps}");
    }
    s.vault.set_split(&4_000, &0);
    s.vault.set_split(&0, &4_000);
    s.vault.set_split(&2_000, &500);

    // The new split applies to the next report: 100 → 20 pool, 5 treasury.
    let alice = s.user(999 * UNIT);
    s.vault.deposit(&alice, &(999 * UNIT));
    s.earn(100 * UNIT);
    assert_eq!(s.vault.report_yield(&EPOCH), (75 * UNIT, 20 * UNIT, 5 * UNIT));
}

#[test]
#[cfg(feature = "demo")]
fn after_a_loss_nothing_is_split_until_the_high_water_mark_is_recovered() {
    let s = setup();
    let alice = s.user(999 * UNIT);
    s.vault.deposit(&alice, &(999 * UNIT)); // 1,000 nEUR, price 1.0

    s.vault.simulate_loss(&500); // 5% out: 950 nEUR, price 0.95
    assert_eq!(s.vault.total_assets(), 950 * UNIT);
    assert_eq!(s.token.balance(&s.treasury), 50 * UNIT);
    assert_eq!(s.vault.share_price(), 9_500_000);
    assert_eq!(s.vault.high_water_price(), PRICE_SCALE);

    // Recovering 30 (price 0.98): everything stays with the savers.
    s.earn(30 * UNIT);
    assert_eq!(s.vault.report_yield(&EPOCH), (30 * UNIT, 0, 0));
    assert_eq!(s.token.balance(&s.pool.address), 0);
    assert_eq!(s.vault.high_water_price(), PRICE_SCALE);

    // Exactly at the mark: still nothing to split.
    s.earn(20 * UNIT);
    assert_eq!(s.vault.report_yield(&(EPOCH + 1)), (20 * UNIT, 0, 0));
    assert_eq!(s.vault.share_price(), PRICE_SCALE);

    // Crossing it by 20: only those 20 are split (6 pool, 2 treasury, 12 stay).
    s.earn(20 * UNIT);
    assert_eq!(s.vault.report_yield(&(EPOCH + 2)), (12 * UNIT, 6 * UNIT, 2 * UNIT));
    assert_eq!(s.pool.epoch_info(&(EPOCH + 2)).funded, 6 * UNIT);
    assert_eq!(s.vault.total_assets(), 1_012 * UNIT);
    assert_eq!(s.vault.high_water_price(), 10_120_000);
    s.assert_solvent();
}

#[test]
#[cfg(feature = "demo")]
fn simulate_loss_validates_bps_and_is_admin_only() {
    let s = setup();
    assert_eq!(s.vault.try_simulate_loss(&0), Err(Ok(err(VaultError::InvalidAmount))));
    assert_eq!(s.vault.try_simulate_loss(&10_001), Err(Ok(err(VaultError::InvalidAmount))));
    let attacker = Address::generate(&s.env);
    s.env.mock_auths(&[MockAuth {
        address: &attacker,
        invoke: &MockAuthInvoke { contract: &s.vault.address, fn_name: "simulate_loss", args: (500u32,).into_val(&s.env), sub_invokes: &[] },
    }]);
    assert!(s.vault.try_simulate_loss(&500).is_err());
}

#[test]
fn only_the_holder_withdraws_and_only_the_admin_reports_and_changes_the_split() {
    let s = setup();
    let alice = s.user(100 * UNIT);
    let shares = s.vault.deposit(&alice, &(100 * UNIT));
    s.earn(10 * UNIT);
    let bob = Address::generate(&s.env);
    let as_bob = |fn_name: &'static str, args: soroban_sdk::Vec<soroban_sdk::Val>| {
        s.env.mock_auths(&[MockAuth { address: &bob, invoke: &MockAuthInvoke { contract: &s.vault.address, fn_name, args, sub_invokes: &[] } }]);
    };

    as_bob("withdraw", (alice.clone(), shares).into_val(&s.env));
    assert!(s.vault.try_withdraw(&alice, &shares).is_err());
    as_bob("deposit", (alice.clone(), UNIT).into_val(&s.env));
    assert!(s.vault.try_deposit(&alice, &UNIT).is_err());
    as_bob("report_yield", (EPOCH,).into_val(&s.env));
    assert!(s.vault.try_report_yield(&EPOCH).is_err());
    as_bob("set_split", (0u32, 0u32).into_val(&s.env));
    assert!(s.vault.try_set_split(&0, &0).is_err());
    assert_eq!(s.vault.shares_of(&alice), shares);

    // With the right signatures it works, and the signer recorded is the expected one.
    s.env.mock_all_auths();
    s.vault.withdraw(&alice, &shares);
    assert_eq!(s.env.auths()[0].0, alice);
    let signed_by = |who: &Address| s.env.auths().iter().any(|(a, _)| a == who);
    s.vault.report_yield(&EPOCH);
    assert!(signed_by(&s.admin) && !signed_by(&bob));
    s.vault.set_split(&0, &0);
    assert!(signed_by(&s.admin) && !signed_by(&bob));
}

#[test]
fn rejects_invalid_amounts() {
    let s = setup();
    let alice = s.user(100 * UNIT);
    assert_eq!(s.vault.try_deposit(&alice, &0), Err(Ok(err(VaultError::InvalidAmount))));
    assert_eq!(s.vault.try_deposit(&alice, &-1), Err(Ok(err(VaultError::InvalidAmount))));
    let shares = s.vault.deposit(&alice, &(10 * UNIT));
    assert_eq!(s.vault.try_withdraw(&alice, &0), Err(Ok(err(VaultError::InsufficientShares))));
    assert_eq!(s.vault.try_withdraw(&alice, &(shares + 1)), Err(Ok(err(VaultError::InsufficientShares))));
}

#[test]
fn persistent_entries_extend_their_ttl_when_written() {
    let s = setup();
    let alice = s.user(100 * UNIT);
    s.vault.deposit(&alice, &(10 * UNIT));
    let (shares_ttl, instance_ttl) = s.env.as_contract(&s.vault.address, || {
        (s.env.storage().persistent().get_ttl(&DataKey::Shares(alice.clone())), s.env.storage().instance().get_ttl())
    });
    assert_eq!(shares_ttl, TTL_EXTEND_TO);
    assert_eq!(instance_ttl, TTL_EXTEND_TO);
}
