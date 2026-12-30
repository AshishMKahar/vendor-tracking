# GitHub setup (Phase 0, before any code change)

Goal: the starter code + this `docs/` folder are in a **private GitHub repository** before Claude Code changes
anything, so every phase can be committed and pushed, and the team (incl. the database side) can work with it.

## 1. Create the repository (on github.com, done by the user)
1. Log in to github.com → "+" (top right) → **New repository**.
2. Name: `vendor-tracking`, visibility **Private**.
3. **Do not** add a README, .gitignore or license (the project already has them).
4. Create → copy the repository URL (HTTPS, e.g. `https://github.com/<user>/vendor-tracking.git`).
5. Later: Settings → Collaborators → invite teammates.

## 2. First commit and push (in the project folder; Claude Code may do this with approval)
```bash
git init                      # skip if the folder is already a git repo
git status                    # check: .env, node_modules, supabase/.temp must NOT appear
git add .
git commit -m "P0: starter code (10 Dec) + docs"
git branch -M main
git remote add origin https://github.com/<user>/vendor-tracking.git
git push -u origin main
```
- Login for `git push` over HTTPS: GitHub asks for a username and a **personal access token** as password
  (github.com → Settings → Developer settings → Personal access tokens), or use the GitHub CLI (`gh auth login`)
  or an SSH key.
- `.gitignore` must contain at least: `node_modules/`, `.env`, `supabase/.temp/`, `.expo/`, `dist/`.

## 3. Working rules for the whole project
- Work on `main` with small commits, or one branch per phase (`phase-4-vendor-lists`) merged after approval –
  the user decides in Phase 0.
- **After every approved phase:** commit with a message starting with the phase (`P4: V2 My jobs grouped by SO`)
  and **remind the user to push** (or ask "Shall I push to GitHub now?" and push only after a yes).
- Also suggest an intermediate commit + push after any bigger working step inside a phase.
- Never commit secrets: `.env`, Supabase keys of hosted projects, personal access tokens.
  Only `.env.example` (with placeholder values) goes into the repo.
- Never force-push or rewrite history unless the user asks.
