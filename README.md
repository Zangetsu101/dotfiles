# .dotfiles

| Config                | Path                     |
| --------------------- | ------------------------ |
| Bash                  | `bash/`                  |
| Neovim                | `nvim/`                  |
| tmux                  | `tmux/`                  |
| Alacritty             | `alacritty/`             |
| Starship              | `starship/starship.toml` |
| Git                   | `git/`                   |
| GitHub App (bot)      | `github-app/`            |
| Claude Code           | `claude/`                |
| Gemini / Antigravity  | `gemini/`                |
| Pi                    | `pi/agent/`              |
| Agent-agnostic config | `agents/`                |
| opencrvs-core         | `opencrvs-core/`         |
| T3 Code               | `t3code/`                |

## Tools

### Core

| Tool | Used for |
| ---- | -------- |
| [Alacritty](https://alacritty.org/) | Terminal emulator |
| [tmux](https://github.com/tmux/tmux) | Terminal multiplexer |
| [TPM](https://github.com/tmux-plugins/tpm) | tmux plugin management |
| [Neovim](https://neovim.io/) | Editor |
| [Starship](https://starship.rs/) | Shell prompt |
| [keychain](https://www.funtoo.org/Funtoo:Keychain) | Reuse an SSH agent between shells |
| `ssh-askpass` | Prompt for SSH key passphrases from non-interactive commands |
| [ripgrep](https://github.com/BurntSushi/ripgrep) | Telescope text search in Neovim |
| Build tools (`make`, compiler) | Native Neovim plugins such as Telescope FZF |
| [Nerd Font](https://www.nerdfonts.com/) | Neovim and terminal icons |

On Ubuntu, the packaged core dependencies can be installed with:

```sh
sudo apt install build-essential keychain openssh-client ssh-askpass ripgrep tmux neovim alacritty
```

Install Starship and TPM using their linked installation instructions.

### Optional shell integrations

The Bash configuration detects these tools and only initializes those that are installed:

- [NVM](https://github.com/nvm-sh/nvm) and [pnpm](https://pnpm.io/)
- [Rust/Cargo](https://rustup.rs/)
- [kubectl](https://kubernetes.io/docs/tasks/tools/)
- [Android SDK](https://developer.android.com/tools)
- [Maestro](https://maestro.mobile.dev/)
- [pass-otp](https://github.com/tadfisher/pass-otp), for the completion of `pass otp`

### One-time passwords

[pass-otp](https://github.com/tadfisher/pass-otp) adds one-time passwords (OTP) to
[pass](https://www.passwordstore.org/). On Ubuntu, install it with:

```sh
sudo apt install pass pass-otp oathtool zbar-tools
```

`oathtool` generates the codes. `zbar-tools` is optional and reads QR codes from
image files.

## Setup

Symlink each config to where the tool expects it:

```sh
printf '%s\n' '[ -f "$HOME/.dotfiles/bash/bashrc" ] && source "$HOME/.dotfiles/bash/bashrc"' >> ~/.bashrc
ln -s ~/.dotfiles/tmux ~/.config/tmux
ln -s ~/.dotfiles/nvim ~/.config/nvim
ln -s ~/.dotfiles/alacritty ~/.config/alacritty
ln -s ~/.dotfiles/starship/starship.toml ~/.config/starship.toml
ln -s ~/.dotfiles/git ~/.config/git
mkdir -p ~/.config/github-app ~/.local/bin && chmod 700 ~/.config/github-app
ln -sf ~/.dotfiles/github-app/config.json ~/.config/github-app/config.json
ln -sf ~/.dotfiles/github-app/bin/gh-app-token ~/.local/bin/gh-app-token
ln -sf ~/.dotfiles/github-app/bin/git ~/.local/bin/git
ln -sf ~/.dotfiles/github-app/bin/gh ~/.local/bin/gh
ln -sf ~/.dotfiles/github-app/bin/gh-attach-token-store ~/.local/bin/gh-attach-token-store
sudo ln -sf ~/.local/bin/git /usr/local/bin/git
sudo ln -sf ~/.local/bin/gh /usr/local/bin/gh
ln -s ~/.dotfiles/pi/agent/* ~/.pi/agent/
ln -s ~/.dotfiles/claude/* ~/.claude/
ln -s ~/.dotfiles/gemini/GEMINI.md ~/.gemini/GEMINI.md
ln -s ~/.dotfiles/gemini/config/skills ~/.gemini/config/skills
ln -s ~/.dotfiles/agents ~/.agents
mkdir -p ~/.t3/tools && ln -s ~/.dotfiles/t3code/thread-lifecycle ~/.t3/tools/thread-lifecycle
ln -s ~/.dotfiles/agents/AGENTS.md ~/.codex/AGENTS.md
npm --prefix ~/.dotfiles/pi/agent install
git -C ~/.dotfiles config core.hooksPath .githooks
~/.local/bin/gh-attach-token-store
```

`opencrvs-core/` holds local-only setup for the opencrvs-core worktrees. Run
`~/.dotfiles/opencrvs-core/bin/worktree-overlay` once from inside the repo. It
links `overlay/` into every worktree and installs a `post-checkout` hook, so new
worktrees get the overlay too. Its header explains the details; tests are in
`opencrvs-core/test/`.

`t3code/thread-lifecycle/` holds the scripts that settle T3 Code threads after a
merge, release their devices, and link local files into new worktrees. T3 Code
settings, systemd user units and the Git hooks of projects call them through
`~/.t3/tools/thread-lifecycle`. They need Node 24.2 or later.

The pre-commit hook runs Pi tests, type checking, and dependency validation when
`pi/agent/` has staged changes. Stage or stash all changes in that directory first;
the hook rejects unstaged and untracked Pi files so it checks the staged code.
Git's `--no-verify` option bypasses the hook.

Put machine- or employer-specific Bash settings in `bash/bashrc.local`;
the shared Bash configuration loads this gitignored file when present.

Put machine-specific Git settings in `git/config.local`; the shared Git
configuration includes this gitignored file when present.

Put machine-specific tmux settings in `tmux/tmux.local.conf`; the shared tmux
configuration sources this gitignored file when present.

### GitHub App (bot)

The `git` and `gh` wrappers in `github-app/bin/` use the bot's installation
token. Read this section before you run the GitHub App lines in the setup block.

- **Dependencies:** `gh-app-token` needs `python3` and `openssl`.
  `gh-attach-token-store` needs `secret-tool` (Ubuntu package `libsecret-tools`)
  and a running Secret Service, such as GNOME Keyring. Install `gh`
  from [GitHub's apt repository](https://github.com/cli/cli/blob/trunk/docs/install_linux.md).
  The wrapper runs the first real `gh` after itself on `PATH`, which is usually
  `/usr/bin/gh`. Ubuntu's own `gh` package is old.
- **Existing binaries:** `ln -sf` replaces files without a warning. Before you
  link the wrappers, move any real `git` or `gh` binary out of `~/.local/bin`
  and `/usr/local/bin`.
- **Links in `/usr/local/bin`:** the T3 Code server's `PATH` has `/usr/local/bin`
  before `~/.local/bin`. Without these links, the server does not use the wrappers.
- **Private key:** put the key at `~/.config/github-app/private-key.pem`
  (`chmod 600`). Keep it only on the local machine.
- **Scope:** the default `"t3-only"` scope uses the bot only in T3 Code agent
  threads (`T3CODE_THREAD_ID` is set). Put overrides in
  `~/.config/github-app/config.local.json`:
  - `{"ghScope": "always"}`: `gh` always uses the bot, which includes the
    T3 Code server. `git` uses the bot only in agent threads.
  - `{"scope": "always"}`: `git` and `gh` always use the bot. Use this on a
    dedicated bot machine.
- **Attachments:** GitHub does not accept installation tokens for media
  uploads. In the bot scope, for each `gh` command with `--attach`, the `gh`
  wrapper uses your own fine-grained personal access token (PAT). The comment or edit then shows
  your name. Other commands keep the bot token.
  - Make a fine-grained PAT with read and write access to Contents, Issues and
    Pull requests on the repositories that you need.
  - Run `gh-attach-token-store` and paste the token. The script checks the
    token, stores it in the keyring through `secret-tool`, and shows the
    expiry date. The last line of the setup block runs it. It must be the last
    line. It waits for input, so it would read the next pasted line as the
    token.
  - When the token expires, `--attach` commands fail with a note from the
    wrapper. Make a new token and run `gh-attach-token-store` again.
  - Tests: `github-app/test/gh-attach.test.sh`.
- **Check:** run `gh api /installation/repositories` from an agent thread. It
  lists the repositories that the bot can access. `gh api /app` always fails
  through the wrapper, because that endpoint needs an app JWT, not an
  installation token.

> `claude/skills` and `gemini/config/skills` are symlinks to `agents/skills/`, so Claude Code, Gemini/Antigravity, and any other agent share the same skills.
