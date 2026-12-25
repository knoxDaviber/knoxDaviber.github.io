#!/bin/sh
# Run this BEFORE changing how the page looks: ./history/keep.sh 2027-01-31 "What this look was"
# It freezes the current page in history/DATE and prints the line to add to the list in index.html.
set -eu
cd "$(dirname "$0")/.."
day=$1 note=$2 to="history/$1"
[ ! -e "$to" ] || { echo "$to already exists" >&2; exit 1; }
mkdir -p "$to"
cp index.html "$to/"
[ ! -d shelf ] || cp -r shelf "$to/"
bar='<a href="/" style="position:fixed;z-index:99;left:50%;bottom:14px;transform:translateX(-50%);padding:9px 16px;background:#f5b82e;color:#22150b;font:600 15px/1.3 system-ui,sans-serif;text-decoration:none;white-space:nowrap">Old page from '"$day"'. Back to today</a>'
sed -i "s|</body>|$bar\n</body>|; s|<head>|<head>\n  <meta name=\"robots\" content=\"noindex\">|" "$to/index.html"
echo "Now save a 480 px wide picture of it as $to.avif and add this to the list, newest first:"
echo "        <li><a href=\"/$to/\"><img src=\"/$to.avif\" alt=\"\" width=\"480\" height=\"300\" loading=\"lazy\"><time datetime=\"$day\">$day</time> $note</a></li>"
