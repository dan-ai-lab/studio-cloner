# Studio Cloner

This folder is a Claude Code skill. When the user shares reference videos (links or files)
or asks to study, copy, clone, match or learn an editing style, use the **studio-cloner** skill
in `.claude/skills/studio-cloner/SKILL.md` and follow its steps in order.

- Run every command yourself with `node studio.mjs <command>`; the user never has to type one.
- Speak plainly. Explain only what the user must do (choose videos, drop sound files, approve).
- Reference media, sheets and proof videos stay in `work/` (gitignored). Never copy creator
  footage, words, logos or faces into `styles/` or into the demo.
- Saved styles live in `styles/<name>/`. Do not change an existing style unless asked.
