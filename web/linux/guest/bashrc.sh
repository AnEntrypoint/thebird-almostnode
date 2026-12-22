[ -f /etc/bash.bashrc ] && . /etc/bash.bashrc
[ -f ~/.bashrc ] && . ~/.bashrc

__thebird_mark() {
  local status=$?
  printf '\e]133;D;%s\a\e]7;file://%s\a' "$status" "$PWD"
  history -a
  return "$status"
}
PROMPT_COMMAND=(__thebird_mark "${PROMPT_COMMAND[@]}")
PS0='\e]133;C\a'"${PS0-}"
PS1='\[\e]133;A\a\]'"$PS1"'\[\e]133;B\a\]'
