# Writing Standard (ASD-STE100)

All written text in this repository follows the writing rules of ASD-STE100
Simplified Technical English (STE). This file is a summary of the main rules.
The official specification is at <https://www.asd-ste100.org/>.

## Scope

Apply this standard to:

- Agent replies to the user.
- Documentation, specs, plans, reviews, and README files.
- OpenAPI descriptions and other API contract text.
- UI text, error messages, and code comments.
- Commit messages and pull request descriptions.

Do not change:

- Code, identifiers, commands, file paths, and quoted error text.
- Generated files. Change their source, then generate the files again.
- Approved historical records (specs, plans, reviews). Apply the standard to new text only.

## Language

- **English text:** Use the STE rules and the STE dictionary of approved words.
- **Indonesian and other languages:** Use the same writing rules. The STE dictionary is
  English only. Use simple, common words that have one meaning.
- **Technical names:** Do not translate them. Keep code identifiers, API names, and
  domain terms from `docs/product-context.md` as they are.

## Rules

### Words

1. Use one word for one meaning. Use the same term for the same thing in all locations.
2. Use the technical names from `docs/product-context.md` and the code. Do not use synonyms.
3. Use a verb to show an action. Do not use a noun made from a verb
   ("do the validation" becomes "validate").
4. Do not make a cluster of more than three nouns. Divide the cluster, or add words.
5. Do not use slang, idioms, or vague words ("etc.", "and so on", "simply", "just").

### Sentences

6. Write a procedural sentence with a maximum of 20 words.
7. Write a descriptive sentence with a maximum of 25 words.
8. Write one instruction in one sentence. You can write two actions in one sentence
   only if they occur at the same time.
9. Use the active voice. Use the passive voice only in descriptive text, when the
   actor is not known or not important.
10. Use simple tenses: present, past, and future.
11. Put a condition before the instruction: "If the key is revoked, create a new key."
12. Do not remove words to make the text shorter (articles, "that", conjunctions).

### Procedures

13. Write an instruction in the command form.
14. Write the steps as a numbered list, in the sequence of the work.
15. Put a warning before the step that it applies to. Start the warning with a clear
    command, then give the reason.

### Descriptive text

16. Write one topic in one paragraph. Use a maximum of six sentences in one paragraph.
17. Start a paragraph with the most important information.
18. Use a bulleted list for parallel items.

## Check before you finish

Examine each sentence of new text:

1. Count the words. If a sentence is too long, make it into two sentences.
2. Find each instruction. Make sure that each instruction has its own sentence.
3. Find each passive sentence. If the actor is known, change it to the active voice.
4. Find each technical term. Make sure that the term is the same in all locations.

## Example

Before:

> The API key should be stored by the backend team in their secret manager, since it is
> only displayed once and cannot be retrieved later.

After:

1. Copy the API key immediately. The ERP shows the key one time only.
2. Store the key in the secret manager of your backend server.

Indonesian, same rules:

1. Salin API key segera. ERP menampilkan key hanya satu kali.
2. Simpan key di secret manager server backend Anda.
