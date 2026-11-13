//! DemoVault (SPEC.md, "Contratos Soroban"): one per cohort. Non-custodial share
//! accounting in nEUR (7 decimals) with a per-account cap and a total cap. Yield is
//! split only above the high-water mark: pool_bps to LeaguePool (for an epoch),
//! treasury_bps to the treasury, and the rest stays in the vault and raises the share
//! price. The saver's floor (60%) is a constant, not configurable.
//!
//! OpenZeppelin Stellar 0.8.0 has no vault module, so the share accounting is written
//! here with the interface of SPEC.md. Rounding always favours the vault.
#![no_std]

use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype, panic_with_error, symbol_short, token, vec, Address, Env, IntoVal,
};
use stellar_access::ownable;

/// Saver's floor: the user share can never go below 60% (constant, not configurable).
pub const MIN_USER_BPS: u32 = 6_000;
/// Share price with 7 decimals.
pub const PRICE_SCALE: i128 = 10_000_000;
pub const BPS: i128 = 10_000;
/// About 30 days of ledgers (5 s each); entries are extended to this on every write.
pub const TTL_EXTEND_TO: u32 = 30 * 17_280;
pub const TTL_THRESHOLD: u32 = TTL_EXTEND_TO - 17_280;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Asset,
    LeaguePool,
    Treasury,
    PoolBps,
    TreasuryBps,
    CapAccount,
    CapTotal,
    TotalShares,
    Assets,
    HighWater,
    Shares(Address),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum VaultError {
    InvalidAmount = 1,
    AccountCapExceeded = 2,
    TotalCapExceeded = 3,
    InsufficientShares = 4,
    InvalidSplit = 5,
    ZeroShares = 6,
    EmptyVault = 7,
}

/// The part of LeaguePool the vault calls.
#[contractclient(name = "LeaguePoolClient")]
pub trait LeaguePoolInterface {
    fn fund(e: Env, from: Address, epoch: u64, amount: i128);
}

#[contractevent(topics = ["deposit"], data_format = "vec")]
pub struct Deposit {
    #[topic]
    pub from: Address,
    pub amount: i128,
    pub shares: i128,
}

#[contractevent(topics = ["withdraw"], data_format = "vec")]
pub struct Withdraw {
    #[topic]
    pub from: Address,
    pub shares: i128,
    pub amount: i128,
}

#[contractevent(topics = ["yield"], data_format = "vec")]
pub struct Yield {
    #[topic]
    pub epoch: u64,
    pub gain: i128,
    pub to_pool: i128,
    pub to_treasury: i128,
    pub hwm: i128,
}

#[contractevent(topics = ["loss"], data_format = "single-value")]
pub struct Loss {
    pub amount: i128,
}

#[contract]
pub struct DemoVault;

fn get_i128(e: &Env, key: &DataKey) -> i128 {
    e.storage().instance().get(key).unwrap_or(0)
}

fn get_u32(e: &Env, key: &DataKey) -> u32 {
    e.storage().instance().get(key).unwrap_or(0)
}

fn get_address(e: &Env, key: &DataKey) -> Address {
    e.storage().instance().get(key).expect("not initialised")
}

fn bump_instance(e: &Env) {
    e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn read_shares(e: &Env, account: &Address) -> i128 {
    e.storage().persistent().get(&DataKey::Shares(account.clone())).unwrap_or(0)
}

fn set_shares(e: &Env, account: &Address, shares: i128) {
    let key = DataKey::Shares(account.clone());
    e.storage().persistent().set(&key, &shares);
    e.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn check_split(e: &Env, pool_bps: u32, treasury_bps: u32) {
    // Saturating so huge inputs fail the check instead of overflowing.
    if 10_000u32.saturating_sub(pool_bps.saturating_add(treasury_bps)) < MIN_USER_BPS || pool_bps.saturating_add(treasury_bps) > 10_000 {
        panic_with_error!(e, VaultError::InvalidSplit);
    }
}

/// Value of `shares` at the current accounting, rounded down (in favour of the vault).
fn value_of_shares(e: &Env, shares: i128) -> i128 {
    let total = get_i128(e, &DataKey::TotalShares);
    if total == 0 {
        return 0;
    }
    shares * get_i128(e, &DataKey::Assets) / total
}

#[contractimpl]
impl DemoVault {
    #[allow(clippy::too_many_arguments)]
    pub fn __constructor(
        e: Env,
        admin: Address,
        asset: Address,
        league_pool: Address,
        treasury: Address,
        pool_bps: u32,
        treasury_bps: u32,
        cap_account: i128,
        cap_total: i128,
    ) {
        check_split(&e, pool_bps, treasury_bps);
        ownable::set_owner(&e, &admin);
        let s = e.storage().instance();
        s.set(&DataKey::Asset, &asset);
        s.set(&DataKey::LeaguePool, &league_pool);
        s.set(&DataKey::Treasury, &treasury);
        s.set(&DataKey::PoolBps, &pool_bps);
        s.set(&DataKey::TreasuryBps, &treasury_bps);
        s.set(&DataKey::CapAccount, &cap_account);
        s.set(&DataKey::CapTotal, &cap_total);
        s.set(&DataKey::TotalShares, &0i128);
        s.set(&DataKey::Assets, &0i128);
        s.set(&DataKey::HighWater, &PRICE_SCALE);
        bump_instance(&e);
    }

    /// The user signs. Mints shares at the current share price (rounded down).
    pub fn deposit(e: Env, from: Address, amount: i128) -> i128 {
        from.require_auth();
        bump_instance(&e);
        if amount <= 0 {
            panic_with_error!(&e, VaultError::InvalidAmount);
        }
        let assets = get_i128(&e, &DataKey::Assets);
        let total = get_i128(&e, &DataKey::TotalShares);
        let held = read_shares(&e, &from);
        if value_of_shares(&e, held) + amount > get_i128(&e, &DataKey::CapAccount) {
            panic_with_error!(&e, VaultError::AccountCapExceeded);
        }
        if assets + amount > get_i128(&e, &DataKey::CapTotal) {
            panic_with_error!(&e, VaultError::TotalCapExceeded);
        }
        let minted = if total == 0 {
            amount
        } else {
            if assets == 0 {
                panic_with_error!(&e, VaultError::EmptyVault);
            }
            amount * total / assets
        };
        if minted <= 0 {
            panic_with_error!(&e, VaultError::ZeroShares);
        }
        token::Client::new(&e, &get_address(&e, &DataKey::Asset)).transfer(&from, &e.current_contract_address(), &amount);
        set_shares(&e, &from, held + minted);
        e.storage().instance().set(&DataKey::TotalShares, &(total + minted));
        e.storage().instance().set(&DataKey::Assets, &(assets + amount));
        Deposit { from, amount, shares: minted }.publish(&e);
        minted
    }

    /// The user signs. Burns shares and returns their value (rounded down).
    pub fn withdraw(e: Env, from: Address, shares: i128) -> i128 {
        from.require_auth();
        bump_instance(&e);
        let held = read_shares(&e, &from);
        if shares <= 0 || shares > held {
            panic_with_error!(&e, VaultError::InsufficientShares);
        }
        let amount = value_of_shares(&e, shares);
        let total = get_i128(&e, &DataKey::TotalShares);
        let assets = get_i128(&e, &DataKey::Assets);
        set_shares(&e, &from, held - shares);
        e.storage().instance().set(&DataKey::TotalShares, &(total - shares));
        e.storage().instance().set(&DataKey::Assets, &(assets - amount));
        if amount > 0 {
            token::Client::new(&e, &get_address(&e, &DataKey::Asset)).transfer(&e.current_contract_address(), &from, &amount);
        }
        Withdraw { from, shares, amount }.publish(&e);
        amount
    }

    /// Admin. Splits the gain since the last report, only above the high-water mark.
    /// Calls LeaguePool.fund(vault, epoch, to_pool). Returns (to_vault, to_pool, to_treasury).
    pub fn report_yield(e: Env, epoch: u64) -> (i128, i128, i128) {
        ownable::enforce_owner_auth(&e);
        bump_instance(&e);
        let vault = e.current_contract_address();
        let asset = token::Client::new(&e, &get_address(&e, &DataKey::Asset));
        let assets = get_i128(&e, &DataKey::Assets);
        let total = get_i128(&e, &DataKey::TotalShares);
        let gain = asset.balance(&vault) - assets;
        if gain <= 0 || total == 0 {
            return (0, 0, 0);
        }
        let hwm = get_i128(&e, &DataKey::HighWater);
        // Assets the vault would hold exactly at the high-water mark (rounded up, in its favour).
        let at_mark = (hwm * total + PRICE_SCALE - 1) / PRICE_SCALE;
        let distributable = (assets + gain - at_mark).clamp(0, gain);
        let to_pool = distributable * i128::from(get_u32(&e, &DataKey::PoolBps)) / BPS;
        let to_treasury = distributable * i128::from(get_u32(&e, &DataKey::TreasuryBps)) / BPS;
        if to_treasury > 0 {
            asset.transfer(&vault, &get_address(&e, &DataKey::Treasury), &to_treasury);
        }
        if to_pool > 0 {
            let pool = get_address(&e, &DataKey::LeaguePool);
            // LeaguePool.fund moves the tokens from the vault: authorise that transfer.
            e.authorize_as_current_contract(vec![
                &e,
                InvokerContractAuthEntry::Contract(SubContractInvocation {
                    context: ContractContext {
                        contract: asset.address.clone(),
                        fn_name: symbol_short!("transfer"),
                        args: (vault.clone(), pool.clone(), to_pool).into_val(&e),
                    },
                    sub_invocations: vec![&e],
                }),
            ]);
            LeaguePoolClient::new(&e, &pool).fund(&vault, &epoch, &to_pool);
        }
        let to_vault = gain - to_pool - to_treasury;
        let new_assets = assets + to_vault;
        e.storage().instance().set(&DataKey::Assets, &new_assets);
        let price = new_assets * PRICE_SCALE / total;
        let new_hwm = if price > hwm { price } else { hwm };
        e.storage().instance().set(&DataKey::HighWater, &new_hwm);
        Yield { epoch, gain, to_pool, to_treasury, hwm: new_hwm }.publish(&e);
        (to_vault, to_pool, to_treasury)
    }

    /// Admin, demo feature only. Sends `bps` of the assets to the treasury; the mark stays.
    #[cfg(feature = "demo")]
    pub fn simulate_loss(e: Env, bps: u32) {
        ownable::enforce_owner_auth(&e);
        bump_instance(&e);
        if bps == 0 || bps > 10_000 {
            panic_with_error!(&e, VaultError::InvalidAmount);
        }
        let assets = get_i128(&e, &DataKey::Assets);
        let amount = assets * i128::from(bps) / BPS;
        if amount > 0 {
            token::Client::new(&e, &get_address(&e, &DataKey::Asset)).transfer(&e.current_contract_address(), &get_address(&e, &DataKey::Treasury), &amount);
            e.storage().instance().set(&DataKey::Assets, &(assets - amount));
        }
        Loss { amount }.publish(&e);
    }

    /// Admin. Fails if 10_000 - pool_bps - treasury_bps < MIN_USER_BPS.
    pub fn set_split(e: Env, pool_bps: u32, treasury_bps: u32) {
        ownable::enforce_owner_auth(&e);
        check_split(&e, pool_bps, treasury_bps);
        e.storage().instance().set(&DataKey::PoolBps, &pool_bps);
        e.storage().instance().set(&DataKey::TreasuryBps, &treasury_bps);
        bump_instance(&e);
    }

    pub fn share_price(e: Env) -> i128 {
        let total = get_i128(&e, &DataKey::TotalShares);
        if total == 0 {
            PRICE_SCALE
        } else {
            get_i128(&e, &DataKey::Assets) * PRICE_SCALE / total
        }
    }

    pub fn shares_of(e: Env, account: Address) -> i128 {
        read_shares(&e, &account)
    }

    pub fn value_of(e: Env, account: Address) -> i128 {
        value_of_shares(&e, read_shares(&e, &account))
    }

    pub fn total_assets(e: Env) -> i128 {
        get_i128(&e, &DataKey::Assets)
    }

    pub fn high_water_price(e: Env) -> i128 {
        get_i128(&e, &DataKey::HighWater)
    }
}

#[cfg(test)]
mod test;
