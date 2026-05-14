# WorldCupBetting — Submission

Implementation of `contracts/contracts/WorldCupBetting.sol` for the World Cup on-chain betting assessment. All 9 scenarios pass.

## Deployment

- **Network:** Ethereum Sepolia (chainId 11155111)
- **WorldCupBetting:** [`0x4451d9fEb6c5Eb3784F04df81d5B3bD931eBDf90`](https://sepolia.etherscan.io/address/0x4451d9fEb6c5Eb3784F04df81d5B3bD931eBDf90)

---

## How to run

```bash
cd contracts
npm install --legacy-peer-deps
npx hardhat test test/WorldCupBetting.assessment.test.ts
```

If Hardhat reports **HH801** on a fresh clone, install the peers it lists and re-run:

```bash
npm install --save-dev \
  "@nomicfoundation/hardhat-ignition-ethers@^0.15.0" \
  "@nomicfoundation/hardhat-ignition@^0.15.16" \
  "@nomicfoundation/ignition-core@^0.15.15" \
  "hardhat-gas-reporter@^1.0.8" \
  "solidity-coverage@^0.8.1" \
  "typechain@^8.3.0" \
  --legacy-peer-deps
```

---

## Test result

```
World Cup on-chain betting (assessment scenarios)
  ✔ Scenario A: group-stage match with three outcomes (1X2) can be created and resolved
  ✔ Scenario B: knockout yes/no market — winner receives net payout after platform fee
  ✔ Scenario C: oracle cannot resolve before kickoff window closes
  ✔ Scenario D: random fan cannot resolve the match
  ✔ Scenario E: no new stakes after the official resolution timestamp
  ✔ Scenario F: slippage guard rejects bets when minShares is too high
  ✔ Scenario G: secondary market — ticket buyer collects if seller picked the winner
  ✔ Scenario H: stablecoin pool — same lifecycle using ERC20 collateral
  ✔ Scenario I: losing side can settle to record reputation without double-claim

9 passing
```

---

## Scenario B — how the 2% platform fee works

When a winner calls `claimWinnings(betId)`, payout is computed pro-rata against the **total pool of the market** (winning side + losing side), weighted by the claimer's `shares` over the total winning shares:

```
grossPayout = (bet.shares * totalPool) / totalWinningShares
fee         = grossPayout * 2 / 100          // PLATFORM_FEE / FEE_DENOMINATOR
netPayout   = grossPayout - fee
```

The fee is accumulated per collateral token in `collectedFees[tokenAddress]` (where `address(0)` = ETH). Only the contract `owner()` can call `withdrawFees(tokenAddress)`, which:

1. Reads the accumulated amount.
2. Resets `collectedFees[tokenAddress] = 0` **before** sending (CEI).
3. Transfers the amount to `owner()` — `.call{value:}` for ETH, `IERC20.transfer` for ERC20.

`getAvailableFees(tokenAddress)` is a view that exposes the pending balance per token. In Scenario B both sides stake 1 ETH; YES wins; `fanFrance` gets ~1.96 ETH net; the owner subsequently withdraws ~0.04 ETH of accrued fees.

---

## Scenario G — how ownership of a position transfers

A bet is identified by its `betId`. There is **no separate "position id" entity** because the test reuses `betId` for listing, buying and claiming:

1. **Seller** (`fanBrazil`) calls `listPosition(betId, price)`. The contract sets `positionsForSale[betId] = true` and `positionPrices[betId] = price`. Bet ownership does **not** change yet.
2. **Buyer** (`neutralFan`) calls `buyPosition(betId)` with `msg.value == price` (ETH market) or with prior `approve` on the ERC20 (token market).
3. Inside `buyPosition` the contract:
   - Reads the current seller from `bet.bettor`.
   - **Rewrites `bet.bettor = msg.sender`** so the buyer becomes the new owner of the same bet.
   - Clears the listing (`positionsForSale[betId] = false`, `positionPrices[betId] = 0`).
   - Pushes `betId` into `userBets[buyer]` so `getUserBets` reflects the new owner.
   - Pays the seller (refunding any ETH excess to the buyer).
4. After resolution, the new owner calls `claimWinnings(betId)`. The `require(msg.sender == bet.bettor)` check now passes for the buyer, who collects the net payout if `bet.outcomeIndex == market.winningOutcome`.

The bet's `shares` and `outcomeIndex` are preserved across the sale — only the owner changes.

---

## Other design decisions

- **`claimWinnings` is uniform for winners and losers.** Losers also reach `claimed = true` and trigger `reputationSystem.updateReputation(msg.sender, false)`. This is what Scenario I asserts: the loser's first call succeeds (no payout, no transfer), the second reverts with `"Already claimed"`.
- **CEI in `claimWinnings`.** `bet.claimed = true` is set **before** any token transfer, and before computing the payout branch. Combined with `nonReentrant`, this neutralises reentrancy from an ERC777-style token transfer or a malicious receiver fallback.
- **`getMarket` uses named return values.** ethers.js only exposes tuple fields by name when the Solidity return parameters are named. The test reads `m.status`, so unnamed returns would silently produce `undefined`.
- **Collateral routing.** ETH markets require `msg.value == _amount` in `placeBet` and `msg.value >= price` in `buyPosition` (with refund of excess). ERC20 markets explicitly reject `msg.value != 0` so a user can't accidentally lose ETH when interacting with a token market.
- **AMM-style shares.** `calculateShares` reuses the curve from the in-repo reference: the first bet on an outcome receives `amount * 100` shares; subsequent bets scale by `(amount * 100 * totalPool) / (newPool * currentPool)`, which is what Scenario F's slippage check (`_minShares = MaxUint256`) implicitly relies on.
- **Reputation contract integration.** `ReputationSystem.updateReputation` is gated by `onlyPredictionMarket`, set by the fixture via `setPredictionMarket(market)`. Calling it from `claimWinnings` for both outcomes is what Scenarios B and I depend on.

---

## Security notes

- `nonReentrant` on every state-mutating external function that moves value: `placeBet`, `claimWinnings`, `buyPosition`, `withdrawFees`.
- `onlyOwner` (from OZ `Ownable`) on `withdrawFees`.
- ETH sends use `.call{value:}` and check the boolean return — no `.transfer()` (avoids the 2300-gas stipend issue).
- `claimed` flag is set before any transfer in both `claimWinnings` and `withdrawFees` (CEI).
- Time and access checks revert with the exact strings the tests expect: `"Too early"`, `"Only arbitrator"`, `"Market closed"`, `"Slippage exceeded"`, `"Already claimed"`.

---

## Files changed

- `contracts/contracts/WorldCupBetting.sol` — full implementation replacing the candidate stub.
- `contracts/package.json` / `contracts/package-lock.json` — added Hardhat toolbox peer dependencies required to run `hardhat test` (otherwise the suite cannot execute).

No other contracts in the repo were modified. `contracts/contracts/PredictionMarket.sol` was read as the documented behavioral reference but left untouched.
