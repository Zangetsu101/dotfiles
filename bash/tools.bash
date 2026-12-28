path_prepend() {
    local dir="$1"
    local new_path=":$PATH:"
    while [[ "$new_path" == *":$dir:"* ]]; do
        new_path="${new_path//:$dir:/:}"
    done
    new_path="${new_path#:}"
    new_path="${new_path%:}"
    PATH="${dir}${new_path:+:$new_path}"
}

path_append() {
    case ":$PATH:" in
        *":$1:"*) ;;
        *) PATH="$PATH:$1" ;;
    esac
}

path_prepend "$HOME/.local/bin"

if [ -n "${WSL_DISTRO_NAME-}" ] && [ -d /mnt/c/Windows/System32/WindowsPowerShell/v1.0 ]; then
    path_append /mnt/c/Windows/System32/WindowsPowerShell/v1.0
fi

export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh"
[ -s "$NVM_DIR/bash_completion" ] && source "$NVM_DIR/bash_completion"

[ -f "$HOME/.cargo/env" ] && source "$HOME/.cargo/env"

export PNPM_HOME="$HOME/.local/share/pnpm"
[ -d "$PNPM_HOME" ] && path_prepend "$PNPM_HOME"

[ -d "$HOME/.maestro/bin" ] && path_append "$HOME/.maestro/bin"

if [ -d "$HOME/Android/Sdk" ]; then
    export ANDROID_HOME="$HOME/Android/Sdk"
    export ANDROID_SDK_ROOT="$ANDROID_HOME"
    path_append "$ANDROID_HOME/platform-tools"
    path_append "$ANDROID_HOME/emulator"
    path_append "$ANDROID_HOME/cmdline-tools/latest/bin"
fi

command -v kubectl >/dev/null && source <(kubectl completion bash)
command -v starship >/dev/null && eval "$(starship init bash)"

# bash-completion loads files by command name, so it never loads this one.
[ -f /usr/share/bash-completion/completions/pass-otp ] && source /usr/share/bash-completion/completions/pass-otp

pass() {
    if [[ ${1-} == generate && ${2-} == -p ]]; then
        shift 2
        PASSWORD_STORE_CHARACTER_SET='[:digit:]' command pass generate "$@"
    else
        command pass "$@"
    fi
}

unset -f path_prepend path_append
