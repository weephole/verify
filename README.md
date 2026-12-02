# Weephole verify

Checks [Weephole](https://weephole.run) on Elysium (chain ID 99901) and on Robinhood Chain (chain ID 4663), where it
launched, from your own machine, with your own RPCs if you like. Nothing is signed or sent.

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
4. **Elysium.** `WeepholeRegistry`, `WeepholePass`, `WeepholeReview` and `WeepholeFeed` have code at the addresses in
   `src/deployment-99901.json`, each created by the transaction and block listed there. The registry, where released
   scans of verified projects are recorded, points at that owner and its attester. The pass and `WeepholeReview` point
   at that owner, treasury and `WeepholeFeed`, and the feed at the same owner and its keeper. The feed is
   HYPE / USD with 8 decimals and its latest answer is inside the pass's 26 hour limit. One pass is $15 for 30 days,
   Token Review is $49, Project Review $149 and Protocol Review $399, and each quote is exactly that price in HYPE at
   the feed's latest answer, rounded up to the next wei.
5. **The API.** `https://weephole.run/v1` is up and lists released checks. For the latest cards, the Weephole score
   follows the published weights and limits: each part carries its published weight, the score is the weighted mean
   unless a named limit holds it, and the word matches the score. The share image of a card is a 1600 x 900 PNG.
6. **Links.** weephole.run and the Robinhood Chain explorer answer.

```
ok    WeepholePass has code at 0xd67857cd2f52114820B7B49966032785320134e3  (3568 bytes)
ok    pass: treasury
ok    pass: quote is worth $15  ($15.0000)
...
ok    feed: fresh, inside the pass's staleness limit  ($66.7145, 5 h 44 min old, limit 26 h)
ok    review: Project Review is $149  ($149)
ok    review: Project Review quote is its price in HYPE at the feed's price, rounded up  (2.23339753726701092 HYPE)
...
ok    card v4-periphery: score follows the published weights and limits  (91 STRONG)
...
59 passed, 0 failed
```

## More

- `npm run verify -- --source ../contracts` also rebuilds every deployed contract from a checkout of
  [weephole/contracts](https://github.com/weephole/contracts) and compares it with the chain, byte for byte.
- `ELYSIUM_RPC_URL`, `ROBINHOOD_RPC_URL` and `WEEPHOLE_URL` point it elsewhere.

## License

MIT
