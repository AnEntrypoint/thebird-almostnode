import _sre
import pathlib
import sys
import unicodedata

MAX = 0x110000
CATS = [
    "Cc", "Cf", "Cn", "Co", "Cs", "Ll", "Lm", "Lo", "Lt", "Lu", "Mc", "Me", "Mn", "Nd", "Nl", "No",
    "Pc", "Pd", "Pe", "Pf", "Pi", "Po", "Ps", "Sc", "Sk", "Sm", "So", "Zl", "Zp", "Zs",
]
CODES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ+-*/"
WIDTHS = ["N", "A", "H", "W", "F", "Na"]
SCRIPTS = ["LATIN", "CYRILLIC", "ARABIC", "DEVANAGARI", "CJK", "HIRAGANA", "KATAKANA", "HANGUL"]
DIGITS = "0123456789abcdefghijklmnopqrstuv"


def b32(n):
    sign = "-" if n < 0 else ""
    n = abs(n)
    out = DIGITS[n % 32]
    while n >= 32:
        n //= 32
        out = DIGITS[n % 32] + out
    return sign + out


def runs(values):
    start = 0
    for i in range(1, len(values) + 1):
        if i == len(values) or values[i] != values[start]:
            yield start, i - start, values[start]
            start = i


def bits(members):
    out = []
    last = 0
    values = [False] * MAX
    for c in members:
        values[c] = True
    for start, length, value in runs(values):
        if value:
            out.append(b32(start - last))
            out.append(b32(length))
            last = start + length
    return " ".join(out)


def mapping(pairs):
    single = []
    multi = []
    for c, text in pairs:
        if len(text) == 1:
            single.append((c, ord(text) - c))
        else:
            multi.append((c, text))
    out = []
    i = 0
    last = 0
    while i < len(single):
        c, delta = single[i]
        best = (1, 1)
        for stride in (1, 2):
            n = 1
            while i + n < len(single) and single[i + n] == (c + n * stride, delta):
                n += 1
            if n > best[0]:
                best = (n, stride)
        count, stride = best
        out.append("%s,%s,%s,%s" % (b32(c - last), b32(count), b32(stride), b32(delta)))
        last = c
        i += count
    extra = ";".join("%s,%s" % (b32(c), ",".join(b32(ord(ch)) for ch in text)) for c, text in multi)
    return " ".join(out), extra


def main():
    chars = [chr(c) for c in range(MAX)]
    cats = [unicodedata.category(ch) for ch in chars]
    every = range(MAX)
    gc = "".join(b32(length) + CODES[CATS.index(value)] for _, length, value in runs(cats))

    def where(test):
        return {c for c in every if test(c)}

    letters = where(lambda c: cats[c] in ("Lm", "Lt", "Lu", "Ll", "Lo"))
    decimal = where(lambda c: cats[c] == "Nd")
    assert letters == where(lambda c: chars[c].isalpha())
    assert decimal == where(lambda c: chars[c].isdecimal())
    digit_extra = where(lambda c: chars[c].isdigit()) - decimal
    numeric = where(lambda c: chars[c].isnumeric())
    alnum = letters | decimal | digit_extra | numeric
    assert alnum == where(lambda c: chars[c].isalnum())
    space = where(lambda c: chars[c].isspace())
    linebreaks = where(lambda c: len(("a" + chars[c] + "b").splitlines()) == 2)
    assert linebreaks == {10, 11, 12, 13, 28, 29, 30, 133, 8232, 8233}
    hidden = ("Cc", "Cf", "Cs", "Co", "Cn", "Zl", "Zp", "Zs")
    assert where(lambda c: chars[c].isprintable()) == where(lambda c: c == 32 or cats[c] not in hidden)
    upper_prop = where(lambda c: chars[c].isupper())
    lower_prop = where(lambda c: chars[c].islower())
    lu = where(lambda c: cats[c] == "Lu")
    ll = where(lambda c: cats[c] == "Ll")
    lt = where(lambda c: cats[c] == "Lt")
    assert lu <= upper_prop and ll <= lower_prop
    assert all(not chars[c].istitle() for c in lower_prop)
    assert lt | upper_prop == where(lambda c: chars[c].istitle())
    cased = where(lambda c: (chars[c] + "a").title()[-1] == "a")
    sigma = chr(0x3A3)
    final, medial = chr(0x3C2), chr(0x3C3)
    ignorable = where(
        lambda c: ("A" + sigma + chars[c]).lower()[1] == final and ("A" + sigma + chars[c] + "A").lower()[1] == medial
    )
    ignorable_base = where(lambda c: cats[c] in ("Mn", "Me", "Cf", "Lm", "Sk"))
    assert cased == upper_prop | lower_prop | lt
    assert ignorable_base <= ignorable
    xid_start = where(lambda c: chars[c] != "_" and chars[c].isidentifier())
    xid_continue = where(lambda c: ("a" + chars[c]).isidentifier())

    for c in every:
        lower = ord(chars[c].lower()[0])
        assert _sre.unicode_tolower(c) == lower, hex(c)
        upper = ord(chars[c].upper()[0])
        assert _sre.unicode_iscased(c) == (lower != c or upper != c), hex(c)

    lower_map = mapping((c, chars[c].lower()) for c in every if chars[c].lower() != chars[c])
    upper_map = mapping((c, chars[c].upper()) for c in every if chars[c].upper() != chars[c])
    title_map = mapping((c, chars[c].title()) for c in every if chars[c].title() != chars[c].upper())
    fold_map = mapping((c, chars[c].casefold()) for c in every if chars[c].casefold() != chars[c].lower())

    combining = [unicodedata.combining(ch) for ch in chars]
    ccc = []
    last = 0
    for start, length, value in runs(combining):
        if value:
            ccc.append("%s,%s,%s" % (b32(start - last), b32(length), b32(value)))
            last = start + length
    widths = "".join(
        b32(length) + CODES[WIDTHS.index(value)]
        for _, length, value in runs([unicodedata.east_asian_width(ch) for ch in chars])
    )

    def kind(c):
        name = unicodedata.name(chars[c], None)
        if name is None:
            return 0
        for i, script in enumerate(SCRIPTS):
            if name.startswith(script):
                assert script == "LATIN" or "LATIN" not in name, name
                return i + 3
        return 2 if "LATIN" in name else 1

    names = "".join(b32(length) + CODES[value] for _, length, value in runs([kind(c) for c in every]))

    tables = {
        "CATEGORIES": " ".join(CATS),
        "GENERAL": gc,
        "DIGIT_EXTRA": bits(digit_extra),
        "NUMERIC": bits(numeric),
        "SPACE": bits(space),
        "OTHER_UPPER": bits(upper_prop - lu),
        "OTHER_LOWER": bits(lower_prop - ll),
        "IGNORABLE_EXTRA": bits(ignorable - ignorable_base),
        "XID_START": bits(xid_start),
        "XID_CONTINUE": bits(xid_continue),
        "LOWER": lower_map[0],
        "LOWER_MULTI": lower_map[1],
        "UPPER": upper_map[0],
        "UPPER_MULTI": upper_map[1],
        "TITLE": title_map[0],
        "TITLE_MULTI": title_map[1],
        "FOLD": fold_map[0],
        "FOLD_MULTI": fold_map[1],
        "COMBINING": " ".join(ccc),
        "WIDTH_NAMES": " ".join(WIDTHS),
        "WIDTH": widths,
        "SCRIPTS": " ".join(SCRIPTS),
        "NAMES": names,
    }
    out = ["export const VERSION = '%s';" % unicodedata.unidata_version]
    out += ["export const %s = '%s';" % (name, value) for name, value in tables.items()]
    here = pathlib.Path(__file__).resolve()
    target = here.parents[2] / "web" / "freefall" / "py" / "unicode_tables.js"
    if len(sys.argv) > 1:
        target = pathlib.Path(sys.argv[1])
    target.write_text("\n".join(out) + "\n", encoding="ascii")
    print(target, target.stat().st_size, {name: len(value) for name, value in tables.items()})


if __name__ == "__main__":
    if sys.version_info[:2] != (3, 13):
        raise SystemExit("run with CPython 3.13")
    main()
