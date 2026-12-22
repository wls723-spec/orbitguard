#![no_std]
//! OrbitGuard — a Soroban spending-policy vault for AI agents.
//!
//! The owner funds the vault and sets a policy (per-transaction cap, daily cap,
//! recipient allowlist, expiry). The agent can call [`OrbitVault::spend`] within
//! that policy. Because the checks and the token transfer happen in the same
//! contract call, a compromised agent cannot exceed the budget, pay a
//! non-allowlisted address, or keep spending after the policy expires — even
//! if it bypasses the OrbitGuard CLI/MCP layer entirely.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    Address, Env, String, Vec,
};

/// Ledger timestamps are Unix seconds. The daily window is a UTC day.
pub const DAY_SECONDS: u64 = 86_400;
/// ~30 days of ledgers at 5s per ledger, used for storage TTL extension.
const TTL_THRESHOLD: u32 = 17_280;
const TTL_EXTEND_TO: u32 = 518_400;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotInitialized = 1,
    AmountNotPositive = 2,
    InvalidLimits = 3,
    InvalidExpiry = 4,
    Paused = 5,
    Expired = 6,
    RecipientNotAllowed = 7,
    ExceedsPerTxLimit = 8,
    ExceedsDailyLimit = 9,
    InsufficientVaultBalance = 10,
    ReceiptNotFound = 11,
    VaultNotEmpty = 12,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Policy {
    pub owner: Address,
    pub agent: Address,
    pub token: Address,
    pub per_tx_limit: i128,
    pub daily_limit: i128,
    /// Unix seconds after which spends are rejected. 0 means no expiry.
    pub expires_at: u64,
    pub paused: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SpendState {
    /// UTC day index (unix seconds / 86_400) the counters below belong to.
    pub day: u64,
    pub spent_today: i128,
    pub total_spent: i128,
    pub receipt_count: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Receipt {
    pub id: u32,
    pub recipient: Address,
    pub amount: i128,
    pub memo: String,
    pub timestamp: u64,
    pub spent_today_after: i128,
    pub total_spent_after: i128,
}

#[contracttype]
pub enum DataKey {
    Policy,
    State,
    Allowed(Address),
    Receipt(u32),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Init {
    #[topic]
    pub owner: Address,
    pub per_tx_limit: i128,
    pub daily_limit: i128,
    pub expires_at: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Deposit {
    #[topic]
    pub from: Address,
    pub amount: i128,
    pub balance: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PolicyChanged {
    #[topic]
    pub owner: Address,
    pub per_tx_limit: i128,
    pub daily_limit: i128,
    pub expires_at: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentChanged {
    #[topic]
    pub agent: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AllowedSet {
    #[topic]
    pub recipient: Address,
    pub allowed: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PausedSet {
    #[topic]
    pub paused: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Withdraw {
    #[topic]
    pub owner: Address,
    pub amount: i128,
    pub remaining: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Closed {
    #[topic]
    pub owner: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Spend {
    #[topic]
    pub id: u32,
    #[topic]
    pub recipient: Address,
    #[topic]
    pub agent: Address,
    pub amount: i128,
    pub memo: String,
    pub spent_today: i128,
}

#[contract]
pub struct OrbitVault;

#[contractimpl]
impl OrbitVault {
    /// Deploy-time configuration. The deployer becomes the owner.
    pub fn __constructor(
        env: Env,
        owner: Address,
        agent: Address,
        token: Address,
        per_tx_limit: i128,
        daily_limit: i128,
        expires_at: u64,
    ) {
        if per_tx_limit <= 0 || daily_limit <= 0 || per_tx_limit > daily_limit {
            panic_with_error!(&env, Error::InvalidLimits);
        }
        let now = env.ledger().timestamp();
        if expires_at != 0 && expires_at <= now {
            panic_with_error!(&env, Error::InvalidExpiry);
        }
        let init_owner = owner.clone();
        let policy = Policy { owner, agent, token, per_tx_limit, daily_limit, expires_at, paused: false };
        let state = SpendState { day: now / DAY_SECONDS, spent_today: 0, total_spent: 0, receipt_count: 0 };
        env.storage().instance().set(&DataKey::Policy, &policy);
        env.storage().instance().set(&DataKey::State, &state);
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        Init { owner: init_owner, per_tx_limit, daily_limit, expires_at }.publish(&env);
    }

    // ───────────────────────────── owner ─────────────────────────────

    /// Pull `amount` of the vault token from `from` into the vault.
    /// Any address may top up the vault; `from` must authorise the transfer.
    pub fn deposit(env: Env, from: Address, amount: i128) -> Result<i128, Error> {
        from.require_auth();
        if amount <= 0 {
            return Err(Error::AmountNotPositive);
        }
        let policy = Self::load_policy(&env);
        let token = token::Client::new(&env, &policy.token);
        let vault = env.current_contract_address();
        token.transfer(&from, &vault, &amount);
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        let balance = token.balance(&vault);
        Deposit { from: from.clone(), amount, balance }.publish(&env);
        Ok(balance)
    }

    /// Replace the spending limits and expiry. Owner only.
    pub fn set_policy(
        env: Env,
        per_tx_limit: i128,
        daily_limit: i128,
        expires_at: u64,
    ) -> Result<Policy, Error> {
        let mut policy = Self::load_policy(&env);
        policy.owner.require_auth();
        if per_tx_limit <= 0 || daily_limit <= 0 || per_tx_limit > daily_limit {
            return Err(Error::InvalidLimits);
        }
        let now = env.ledger().timestamp();
        if expires_at != 0 && expires_at <= now {
            return Err(Error::InvalidExpiry);
        }
        policy.per_tx_limit = per_tx_limit;
        policy.daily_limit = daily_limit;
        policy.expires_at = expires_at;
        env.storage().instance().set(&DataKey::Policy, &policy);
        PolicyChanged { owner: policy.owner.clone(), per_tx_limit, daily_limit, expires_at }.publish(&env);
        Ok(policy)
    }

    /// Hand the agent role to a new address (for example after key rotation).
    pub fn set_agent(env: Env, new_agent: Address) -> Policy {
        let mut policy = Self::load_policy(&env);
        policy.owner.require_auth();
        policy.agent = new_agent;
        env.storage().instance().set(&DataKey::Policy, &policy);
        AgentChanged { agent: policy.agent.clone() }.publish(&env);
        policy
    }

    /// Add or remove a recipient from the allowlist.
    pub fn set_allowed(env: Env, recipient: Address, allowed: bool) -> bool {
        let policy = Self::load_policy(&env);
        policy.owner.require_auth();
        if allowed {
            env.storage().persistent().set(&DataKey::Allowed(recipient.clone()), &true);
            env.storage().persistent().extend_ttl(&DataKey::Allowed(recipient.clone()), TTL_THRESHOLD, TTL_EXTEND_TO);
        } else {
            env.storage().persistent().remove(&DataKey::Allowed(recipient.clone()));
        }
        AllowedSet { recipient: recipient.clone(), allowed }.publish(&env);
        allowed
    }

    /// Emergency stop. While paused, no spend can be executed.
    pub fn set_paused(env: Env, paused: bool) -> bool {
        let mut policy = Self::load_policy(&env);
        policy.owner.require_auth();
        policy.paused = paused;
        env.storage().instance().set(&DataKey::Policy, &policy);
        PausedSet { paused }.publish(&env);
        paused
    }

    /// Sweep the vault back to the owner. Optionally deletes policy state
    /// when the vault is fully drained and `close` is true.
    pub fn withdraw(env: Env, amount: i128, close: bool) -> Result<i128, Error> {
        let policy = Self::load_policy(&env);
        policy.owner.require_auth();
        if amount <= 0 {
            return Err(Error::AmountNotPositive);
        }
        let token = token::Client::new(&env, &policy.token);
        let vault = env.current_contract_address();
        let balance = token.balance(&vault);
        if amount > balance {
            return Err(Error::InsufficientVaultBalance);
        }
        token.transfer(&vault, &policy.owner, &amount);
        let remaining = balance - amount;
        if close && remaining == 0 {
            env.storage().instance().remove(&DataKey::Policy);
            env.storage().instance().remove(&DataKey::State);
            Closed { owner: policy.owner.clone(), amount }.publish(&env);
            return Ok(0);
        }
        Withdraw { owner: policy.owner.clone(), amount, remaining }.publish(&env);
        Ok(remaining)
    }

    // ───────────────────────────── agent ─────────────────────────────

    /// Execute a policy-checked payment from the vault to `recipient`.
    /// Only the configured agent can call this; the agent must authorise the call.
    pub fn spend(env: Env, recipient: Address, amount: i128, memo: String) -> Result<Receipt, Error> {
        let policy = Self::load_policy(&env);
        policy.agent.require_auth();

        let now = env.ledger().timestamp();
        Self::check(&env, &policy, &recipient, amount, now)?;

        let token = token::Client::new(&env, &policy.token);
        let vault = env.current_contract_address();
        let balance = token.balance(&vault);
        if balance < amount {
            return Err(Error::InsufficientVaultBalance);
        }

        token.transfer(&vault, &recipient, &amount);

        let mut state = Self::load_state(&env, now);
        state.spent_today += amount;
        state.total_spent += amount;
        state.receipt_count += 1;
        let id = state.receipt_count;
        env.storage().instance().set(&DataKey::State, &state);

        let receipt = Receipt {
            id,
            recipient: recipient.clone(),
            amount,
            memo: memo.clone(),
            timestamp: now,
            spent_today_after: state.spent_today,
            total_spent_after: state.total_spent,
        };
        let key = DataKey::Receipt(id);
        env.storage().persistent().set(&key, &receipt);
        env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);

        Spend {
            id,
            recipient: recipient.clone(),
            agent: policy.agent.clone(),
            amount,
            memo: memo.clone(),
            spent_today: state.spent_today,
        }
        .publish(&env);
        Ok(receipt)
    }

    // ───────────────────────────── views ─────────────────────────────

    /// Dry-run the policy rules for a candidate spend without touching state.
    /// Returns `Ok(())` if `spend` would be allowed right now.
    pub fn preview(env: Env, recipient: Address, amount: i128) -> Result<(), Error> {
        let policy = Self::load_policy(&env);
        let now = env.ledger().timestamp();
        Self::check(&env, &policy, &recipient, amount, now)
    }

    pub fn policy(env: Env) -> Policy {
        Self::load_policy(&env)
    }

    /// Spend counters with the UTC day rollover applied.
    pub fn state(env: Env) -> SpendState {
        Self::load_state(&env, env.ledger().timestamp())
    }

    pub fn balance(env: Env) -> i128 {
        let policy = Self::load_policy(&env);
        token::Client::new(&env, &policy.token).balance(&env.current_contract_address())
    }

    pub fn allowed(env: Env, recipient: Address) -> bool {
        env.storage().persistent().get(&DataKey::Allowed(recipient)).unwrap_or(false)
    }

    /// How much the agent may still spend today.
    pub fn remaining_today(env: Env) -> i128 {
        let policy = Self::load_policy(&env);
        let state = Self::load_state(&env, env.ledger().timestamp());
        let left = policy.daily_limit - state.spent_today;
        if left < 0 { 0 } else { left }
    }

    pub fn receipt(env: Env, id: u32) -> Result<Receipt, Error> {
        env.storage().persistent().get(&DataKey::Receipt(id)).ok_or(Error::ReceiptNotFound)
    }

    /// Read a contiguous range of receipts starting at `start` (1-based id).
    pub fn receipts(env: Env, start: u32, count: u32) -> Vec<Receipt> {
        let mut out = Vec::new(&env);
        if count == 0 {
            return out;
        }
        let first = if start == 0 { 1 } else { start };
        for id in first..first.saturating_add(count) {
            if let Some(r) = env.storage().persistent().get::<_, Receipt>(&DataKey::Receipt(id)) {
                out.push_back(r);
            }
        }
        out
    }

    // ───────────────────────────── internals ─────────────────────────────

    fn load_policy(env: &Env) -> Policy {
        env.storage()
            .instance()
            .get(&DataKey::Policy)
            .unwrap_or_else(|| panic_with_error!(env, Error::NotInitialized))
    }

    fn load_state(env: &Env, now: u64) -> SpendState {
        let mut state: SpendState = env
            .storage()
            .instance()
            .get(&DataKey::State)
            .unwrap_or_else(|| panic_with_error!(env, Error::NotInitialized));
        let today = now / DAY_SECONDS;
        if state.day != today {
            state.day = today;
            state.spent_today = 0;
        }
        state
    }

    fn check(env: &Env, policy: &Policy, recipient: &Address, amount: i128, now: u64) -> Result<(), Error> {
        if policy.paused {
            return Err(Error::Paused);
        }
        if policy.expires_at != 0 && now > policy.expires_at {
            return Err(Error::Expired);
        }
        if amount <= 0 {
            return Err(Error::AmountNotPositive);
        }
        let allowed = env
            .storage()
            .persistent()
            .get(&DataKey::Allowed(recipient.clone()))
            .unwrap_or(false);
        if !allowed {
            return Err(Error::RecipientNotAllowed);
        }
        if amount > policy.per_tx_limit {
            return Err(Error::ExceedsPerTxLimit);
        }
        let state = Self::load_state(env, now);
        if state.spent_today + amount > policy.daily_limit {
            return Err(Error::ExceedsDailyLimit);
        }
        Ok(())
    }
}
