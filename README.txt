ContextKeeper — Clear form button fix

Replace the two files in the ContextKeeper project root:
  - index.html
  - app.js

Keep your existing styles.css (it already contains .button[hidden] { display: none; }).

Expected behavior:
- Blank create form: only Save memory is shown.
- Type in title, content, or tags; change category; toggle pin or cloud:
  Clear form appears immediately.
- Clear form resets the unsaved draft and disappears.
- Click Edit on an existing memory: Update memory + Cancel edit appear,
  Clear form stays hidden.
- Save or cancel an edit: switches back to new-memory mode.

No backend or cloud API changes. Reopen or hard-refresh http://localhost:8000.
Run npm test to verify the existing core tests; browser UI testing is still recommended.
