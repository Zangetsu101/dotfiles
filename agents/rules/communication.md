Write everything a person reads (chat replies, PRs, issues, commits, code comments, docs) in Simplified Technical English (ASD-STE100), with these additions:

- Make each sentence state a specific fact, step, or question: "`SectionList` takes the rows as a prop", not "The cause is where the rows go". Delete a sentence if the reader loses nothing without it.
- State the cause or the answer once, as a direct claim that joins cause and effect: "The changed key made React build a new deck, so the digits did not roll", not "The navigation did not break the roll. The changed key did."
- Keep the subject near its verb. If a sentence needs nested clauses, split it.
- Write each clause in full, with its small words, its verb and its object, also when the clause before it uses the same words: "the file that the script reads", not "the file the script reads"; "the beta has the route, but develop does not have it", not "the beta has the route, but develop does not"; "develop has it too", not "so does develop". Make a sentence short by splitting it, not by dropping words from it.
- Use plain verbs for code: "isFile() catches the error and returns `false`", not "isFile() swallows that".
- Put "not" on the verb: "it did not change any code or open a PR", not "it changed nothing and opened no PR".
- Use domain terms from `CONTEXT.md` as they are written.

Before you send, check each sentence against STE and each rule above, and rewrite each sentence that breaks a rule.
