# Proof of Skill

Your public work is your credential. Not a certificate you paid for, the actual code you shipped, where anyone can see it.

I have watched people with real skills get passed over because they did not have the right certificate, while people with the certificate could not do the work. So I built this. Paste a GitHub username and it builds a skill passport from their public repos: what they built, in what languages, how much attention it got, and how recently they pushed code. Every skill links to the repos that prove it.

## How it works

1. **You type a GitHub username.** The page reads their public repos from GitHub's public API. No sign in, no token, nothing private.
2. **Skills come from the repos themselves.** The languages used, the topics on each repo, and words in the descriptions. Forks are left out, because a fork is someone else's work.
3. **Levels come from real numbers.** One repo with no stars is Learning. A couple of repos, or a few stars, is Building. Three or more repos, ten or more stars, and code pushed in the last year is Proven. The rule is in the code, so anyone can check the maths.
4. **You can verify it again any time.** Hit "Verify against live GitHub data" and the passport is rebuilt from GitHub right now. It shows what changed since it was made: new repos, new stars, new skills. If nothing changed, it says so.
5. **Endorsements are separate.** People who worked with you can add a note. Those notes are labelled unverified and stored in the browser only, because a nice word from a friend is not the same as code anyone can read.

You can share a passport too. The link holds the username, like `#user=hqmdtbmw`, so anyone opening it gets the same passport built from live data. There is also a button to download the passport as JSON.

## Run it

No build step, no API key, no account. Serve the folder with any static server:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Or drop the folder on GitHub Pages, Netlify or Vercel. It is plain HTML, CSS and JavaScript.

Not sure where to start? Hit "See a demo passport" on the page. It is made-up sample data, clearly labelled as a demo, so you can see how a passport looks before typing a real username.

## Tests

```bash
npm test
```

The tests cover the passport logic: pulling skills out of a repo, setting levels from repos, stars and recency, leaving forks out, comparing a passport against live data to find what changed, the share link round trip, and endorsements. They run with plain Node, no dependencies.

## What it can't see

- Private repos, work done at a job, and anything not on GitHub. A passport with nothing in it does not mean the person has no skills, it means they have no public proof yet.
- GitHub's public API is rate limited without a token. If a lot of people use this at once, GitHub may say wait a few minutes. The page tells you when that happens.

## License

MIT. See [LICENSE](LICENSE).
