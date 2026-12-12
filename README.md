# Weephole verify

Checks [Weephole](https://weephole.run) on Robinhood Chain (chain ID 4663) and on Elysium (chain ID 99901) from your
own machine, with your own RPCs if you like. Nothing is signed or sent.

```bash
git clone https://github.com/weephole/verify && cd verify
npm install
npm run verify
```

What it checks:

1. **Code.** `WeepholeRegistry`, `WeepholePass`, `WeepholeReview`, `WeepholeRouter` and the Chainlink ETH/USD feed have
   code at their published addresses on Robinhood Chain, and each Weephole contract was created by the deployment
   transaction and block listed in `src/deployment-4663.json`.
2. **Roles.** The registry points at the owner and the attester in that file, where released scans of verified
   projects are recorded. The pass and `WeepholeReview` point at that owner, the treasury and the ETH/USD feed. The
   router points at the treasury and the pass, and has no owner.
3. **Prices.** One pass is $15 for 30 days. Token Review is $49, Project Review $149 and Protocol Review $399. The feed
   is ETH / USD with 8 decimals, and each quote is exactly its price in ETH at the feed's latest answer, rounded up to
   the next wei. The router charges 0.5%, or 0.3% for a Pro holder, and holds no ETH between trades.
4. **Elysium.** `WeepholeRegistry`, `WeepholePass`, `WeepholeReview` and `WeepholeFeed` have code at the addresses in
   `src/deployment-99901.json`, each created by the transaction and block listed there. The registry, where a project
   whose contract lives on Elysium is recorded as well, points at that owner and the same attester. The pass and
   `WeepholeReview` point at that owner, treasury and `WeepholeFeed`, and the feed at the same owner and its keeper.
   The feed is HYPE / USD with 8 decimals and its latest answer is inside the pass's 26 hour limit. The pass and the
   three packages cost the same in USD, and each quote is exactly that price in HYPE at the feed's latest answer,
   rounded up to the next wei.
5. **The API.** `https://weephole.run/v1` is up and lists released checks. For the latest cards, the Weephole score
   follows the published weights and limits: each part carries its published weight, the score is the weighted mean
   unless a named limit holds it, and the word matches the score. The share image of a card is a 1600 x 900 PNG.
6. **Links.** weephole.run and the Robinhood Chain explorer answer.

```
ok    WeepholeRouter has code at 0xCC9F7f80BFC26e67ae59EC6667d161b9aeCaBEBe  (4827 bytes)
ok    router: has no owner
ok    pass: quote is worth $15  ($15.0000)
ok    review: Project Review quote is its price in ETH at the feed's price, rounded up  (0.101849927652030394 ETH)
ok    router: fee 0.5%, Pro fee 0.3%  (50 and 30 bps)
...
ok    feed: fresh, inside the pass's staleness limit
ok    review: Project Review is $149  ($149)
...
79 passed, 0 failed
```

## More

- `npm run verify -- --source ../contracts` also rebuilds every deployed contract from a checkout of
  [weephole/contracts](https://github.com/weephole/contracts) and compares it with the chain, byte for byte.
- `ELYSIUM_RPC_URL`, `ROBINHOOD_RPC_URL` and `WEEPHOLE_URL` point it elsewhere.

## License

MIT
