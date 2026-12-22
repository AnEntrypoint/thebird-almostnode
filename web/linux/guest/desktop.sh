#!/bin/bash
set -eu
settings=~/.config/xfce4/xfconf/xfce-perchannel-xml
log=~/.cache/xwayland.log
mkdir -p "$settings" ~/.cache

keep() {
  [ -e "$settings/$1.xml" ] || cat > "$settings/$1.xml"
}
keep xfce4-panel < /etc/xdg/xfce4/panel/default.xml
keep xfwm4 << 'XML'
<?xml version="1.0" encoding="UTF-8"?>
<channel name="xfwm4" version="1.0">
  <property name="general" type="empty">
    <property name="use_compositing" type="bool" value="false"/>
  </property>
</channel>
XML
keep xsettings << 'XML'
<?xml version="1.0" encoding="UTF-8"?>
<channel name="xsettings" version="1.0">
  <property name="Net" type="empty">
    <property name="ThemeName" type="string" value="Adwaita-dark"/>
    <property name="IconThemeName" type="string" value="Adwaita"/>
  </property>
</channel>
XML

coproc X { exec Xwayland -displayfd 1 -geometry "${1:-1280x800}" -decorate -shm -noreset -nolisten tcp 2> "$log"; }
if ! read -r number <&"${X[0]}"; then
  cat "$log" >&2
  exit 1
fi
trap 'kill "$X_PID"' EXIT
unset WAYLAND_DISPLAY
export DISPLAY=":$number" GDK_BACKEND=x11 QT_QPA_PLATFORM=xcb SDL_VIDEODRIVER=x11 XDG_SESSION_TYPE=x11 XDG_CURRENT_DESKTOP=XFCE
xsetroot -solid '#14202b'
dbus-run-session -- xfce4-session
