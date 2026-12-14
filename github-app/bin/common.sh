#!/usr/bin/env bash

find_real_bin() {
  local name="$1"
  local self_real="$2"
  shift 2
  local dir cand

  IFS=':' read -r -a dirs <<< "${PATH:-/usr/bin:/bin}"
  for dir in "${dirs[@]}"; do
    [[ -n "$dir" ]] || continue
    cand="$dir/$name"
    if [[ -x "$cand" && ! -d "$cand" ]]; then
      if [[ "$(readlink -f "$cand")" != "$self_real" ]]; then
        printf '%s\n' "$cand"
        return 0
      fi
    fi
  done

  for cand in "$@"; do
    if [[ -x "$cand" && ! -d "$cand" && "$(readlink -f "$cand")" != "$self_real" ]]; then
      printf '%s\n' "$cand"
      return 0
    fi
  done

  echo "$name wrapper: could not locate real $name binary" >&2
  return 127
}

should_use_bot_scope() {
  local tool="${1:-}"
  if [[ -n "${T3CODE_THREAD_ID:-}" ]]; then
    return 0
  fi
  local local_cfg="${XDG_CONFIG_HOME:-$HOME/.config}/github-app/config.local.json"
  if [[ ! -f "$local_cfg" ]]; then
    return 1
  fi
  grep -q '"scope"[[:space:]]*:[[:space:]]*"always"' "$local_cfg" 2>/dev/null \
    || { [[ -n "$tool" ]] && grep -q "\"${tool}Scope\"[[:space:]]*:[[:space:]]*\"always\"" "$local_cfg" 2>/dev/null; }
}

find_token_helper() {
  local self_real="$1"
  local helper
  helper="$(dirname "$self_real")/gh-app-token"
  if [[ -x "$helper" ]]; then
    printf '%s\n' "$helper"
    return 0
  fi
  printf '%s\n' "$HOME/.local/bin/gh-app-token"
}

USER_ATTACH_TOKEN_KEY=(service github-app account user-attach-token)

wants_user_token_for_attach() {
  local arg
  for arg in "$@"; do
    case "$arg" in
      --) return 1 ;;
      --attach|--attach=*) return 0 ;;
    esac
  done
  return 1
}

user_attach_token() {
  secret-tool lookup "${USER_ATTACH_TOKEN_KEY[@]}" 2>/dev/null
}

# Reads the token from stdin, so that it is not in the argument list of a process.
store_user_attach_token() {
  secret-tool store --label='gh attach token' "${USER_ATTACH_TOKEN_KEY[@]}"
}

find_real_gh() {
  find_real_bin gh "$1" "$HOME/.local/share/mise/shims/gh" /usr/bin/gh
}

# Prints the response headers of GET /user for the token, then the login on the last line.
github_user_response() {
  GH_TOKEN="$1" "${REAL_GH:?}" api -i user --jq .login 2>/dev/null
}

# Only a 401 means that GitHub rejects the token.
is_unauthorized_response() {
  [[ "$(head -n 1 <<< "$1")" == *" 401 "* ]]
}
