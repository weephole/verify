# Weephole verify

Checks [Weephole](https://weephole.run) on Robinhood Chain (chain ID 4663) from your own machine, with your own RPC if
you like. Nothing is signed or sent.

```bash
git clone https://github.com/weephole/verify && cd verify
npm install
npm run verify
```

What it checks:

1. **Code.** `WeepholePass`, `WeepholeRegistry` and the Chainlink ETH/USD feed have code at their published
   addresses, and each Weephole contract was created by the deployment transaction and block listed in
   `src/deployment-4663.json`.
2. **Roles.** The pass points at the owner, the treasury and the ETH/USD feed in that file; the registry at the same
   owner and the attester.
3. **Price.** One pass is $15 for 30 days. The feed is ETH / USD with 8 decimals, and `quote(1)` is exactly $15 in ETH
   at the feed's latest answer, rounded up to the next wei.
4. **The API.** `https://weephole.run/v1` is up and lists released checks. For the latest cards, the Weephole score
   follows the published weights and limits: each part carries its published weight, the score is the weighted mean
   unless a named limit holds it, and the word matches the score. The share image of a card is a 1600 x 900 PNG.
5. **Links.** weephole.run and the explorer answer.

```
ok    WeepholePass has code at 0xd67857cd2f52114820B7B49966032785320134e3  (3568 bytes)
ok    pass: treasury
ok    pass: quote is worth $15  ($15.0000)
ok    card v4-core: score follows the published weights and limits  (78 GOOD)
...
31 passed, 0 failed
```

## More

- `npm run verify -- --source ../contracts` also rebuilds every deployed contract from a checkout of
  [weephole/contracts](https://github.com/weephole/contracts) and compares it with the chain, byte for byte.
- `ROBINHOOD_RPC_URL` and `WEEPHOLE_URL` point it elsewhere.

## License

MIT
