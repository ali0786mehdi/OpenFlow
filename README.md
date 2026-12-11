# OpenFlow

OpenFlow helps students prepare for campus placement tests and technical interviews. Practice data structures and algorithms (DSA), aptitude, and CS fundamentals with **45 exercises** and an **eight-minute mock**. You can get started without an account or API key.

[Live practice library](https://open-flow-sable.vercel.app/dashboard) · [Run locally](#run-locally) · [Find a good first issue](https://github.com/ali0786mehdi/OpenFlow/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22) · [Contribution guide](CONTRIBUTING.md)

## Support OpenFlow

- **Star the repository** if you find OpenFlow useful or enjoy contributing. Your support helps more students and first-time open-source contributors discover the project.
- **Share OpenFlow with fellow learners and developers** who are looking for a welcoming place to practise their skills and begin their open-source journey.
- **Explore our [good first issues](https://github.com/ali0786mehdi/OpenFlow/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22)** and [contribution guide](CONTRIBUTING.md) to get involved. Every thoughtful contribution helps improve the learning experience for the community.

Starring is entirely optional and is not a requirement for issue assignment or contribution review.

## Practice library

| Track | Exercises | What you do |
| --- | ---: | --- |
| [DSA](content/dsa.json) | 16 | Implement a solution in your editor, check the examples, then compare your approach and complexity with the Python reference. Topics include linked lists, binary search, graphs, heaps, dynamic programming, and greedy algorithms. |
| [Aptitude](content/aptitude.json) | 19 | Solve quantitative, logical, and verbal questions. Check the worked answers for topics such as recruiting-funnel data interpretation, work rates, probability, ordering, and compound interest. |
| [CS fundamentals](content/cs.json) | 11 | Answer interview questions on SQL, databases, operating systems, networks, OOP, and Git. Each answer includes an explanation. |

For greedy interview practice, start with [room scheduling](https://open-flow-sable.vercel.app/practice/interview-room-bookings), then try [minimum-cost batch merging](https://open-flow-sable.vercel.app/practice/minimum-batch-merge-cost).

In `/dashboard`, combine search terms across title, topic, track, and DSA difficulty (for example, `medium greedy`) and use **Missed questions** to revisit incorrect quiz answers. DSA exercises are marked self-solved. Guest progress stays in the current browser. On deployments with accounts enabled, signed-in learners get a private dashboard, synced practice answers, and a next exercise for each track. Guest answers stay separate on shared computers. Timed mock attempts remain local to the current tab and learner.

Guest tabs on the same origin share progress. Each exercise is saved separately so edits to different exercises survive concurrent writes. If two tabs edit the same exercise, the last saved value wins. Older saved progress is read as a fallback until that exercise is updated or cleared. Guest progress stays separate across browsers, profiles, and origins, and clearing site data removes it.

For a timed attempt, open `/mock`. Each mock draws three aptitude questions and three CS questions. Refreshing the same tab preserves your answers and deadline. When you finish or time expires, review your score and the explanation for each answer.

## Run locally

Install Node.js 22 with npm, then run:

```sh
git clone https://github.com/ali0786mehdi/OpenFlow.git
cd OpenFlow
npm ci
npm run dev
```

Open the [local practice library](http://localhost:3000/dashboard). For a first coding drill, try [Find a pair within the exact budget](http://localhost:3000/practice/pair-budget).

## Enable learner accounts

1. Create or select a Supabase project for OpenFlow. Apply [the practice answers migration](supabase/migrations/202612090001_practice_answers.sql) with the SQL editor or the Supabase CLI. It enables row-level security and restricts each learner to their own rows.
2. Enable the Email provider and configure an email sender for public sign-ups. Set the Auth Site URL to your OpenFlow origin. Allow the exact callback URL `https://YOUR-OPENFLOW-DOMAIN/account`. For local development, also allow `http://localhost:3000/account`. Email sign-in links must be opened in the browser that requested them.
3. Copy [.env.example](.env.example) to `.env.local` and set the project URL and **publishable** key. Add the same values to the OpenFlow Vercel project and rebuild. Keep secret and service-role keys out of frontend settings.
4. For GitHub sign-in, configure a GitHub OAuth application using the callback URL displayed by Supabase, enable the GitHub provider there, then set `NEXT_PUBLIC_GITHUB_SIGN_IN=true` and rebuild.
5. Visit `/account`, sign in, answer an exercise, and check the dashboard from a second device using the same account. On a test database run [the ownership checks](supabase/tests/owner_access.sql) to exercise guest and two-user permissions.

## Winter of Code Social 2026

OpenFlow is an accepted WOCS project. [Register with Code Social](https://woc.codesocial.tech), then choose a [WOCS issue](https://github.com/ali0786mehdi/OpenFlow/issues?q=is%3Aissue+is%3Aopen+label%3Awocs). Use the [Code Social Discord](https://discord.gg/MSTNyRSPYW) and look for OpenFlow under `#find-a-project` for public project discussions.

Pick an open issue and comment with your approach. The contribution guide covers forking, adding an exercise, and opening a pull request. [Good first issues](https://github.com/ali0786mehdi/OpenFlow/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22) · [Contribution guide](CONTRIBUTING.md)

| If you enjoy… | Start here |
| --- | --- |
| Writing questions and explanations | Add an original exercise to a [question bank](content/). Include a boundary case for DSA or four distinct options and a worked answer for a quiz. |
| Frontend development | Improve the [practice library](app/dashboard/library.tsx) or the [timed mock](app/mock/page.tsx). The app uses Next.js, React, and TypeScript. |
| Testing | Extend the [Python content checks](tests/test_content.py), which validate question entries and run DSA reference solutions against their published examples. |

### Check a contribution

With Python 3 installed, run these commands from the repository root. GitHub Actions runs the same checks on pull requests.

```sh
python -m unittest discover -s tests
npm run typecheck
npm run build
```

## Roadmap

Next on the curriculum roadmap are [SQL query-writing exercises](https://github.com/ali0786mehdi/OpenFlow/issues/6). Later milestones include recursion, backtracking, longer verbal reasoning sets, and coding assessments with language-specific test cases.

[MIT license](LICENSE) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security policy](SECURITY.md)
