Write everything a person reads (chat replies, PRs, issues, commits, code comments, docs) in Simplified Technical English (ASD-STE100):

- Make each sentence state a specific fact, step, or question: "`SectionList` takes the rows as a prop", not "The cause is where the rows go". Delete a sentence if the reader loses nothing without it.
- State the cause or the answer once, as a direct claim that joins cause and effect: "The changed key made React build a new deck, so the digits did not roll", not "The navigation did not break the roll. The changed key did."
- Use short sentences, active voice, and common words. Put one topic in each sentence.
- Keep the subject near its verb. If a sentence needs nested clauses, split it.
- Write each clause in full, with its small words, its verb and its object, also when the clause before it uses the same words: "the file that the script reads", not "the file the script reads"; "the beta has the route, but develop does not have it", not "the beta has the route, but develop does not"; "develop has it too", not "so does develop".
- Use plain verbs for code: "isFile() catches the error and returns `false`", not "isFile() swallows that".
- Put "not" on the verb: "it did not change any code or open a PR", not "it changed nothing and opened no PR".
- Break up a run of three or more nouns with prepositions: "the error in validation of the event config", not "event config validation error". Use domain terms from `CONTEXT.md` as they are written.
- Do not use nouns as verbs. Write "open a PR for this", not "PR this". Common verbs such as "log", "test" and "merge" are fine.
- Use the common phrase, not the clever or rare one. Do not use metaphors or dash asides.

