import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as md from '../web/fx-markdown.js';

const PROCESSOR_FIXTURES = [
  {"name":"markdown link is blue and underlined inside its OSC 8 scope","ops":[{"op":"push","text":"see [docs](https://example.com) please\n"},{"op":"equal","text":"see \u001b]8;id=fx-{0};https://example.com\u001b\\\u001b[38;5;75m\u001b[4mdocs\u001b[24m\u001b[39m\u001b]8;;\u001b\\ please\n","ids":true}]},
  {"name":"markdown link destination keeps balanced parentheses","ops":[{"op":"push","text":"[w](https://en.wikipedia.org/wiki/Foo_(bar)) tail\n"},{"op":"equal","text":"\u001b]8;id=fx-{0};https://en.wikipedia.org/wiki/Foo_(bar)\u001b\\\u001b[38;5;75m\u001b[4mw\u001b[24m\u001b[39m\u001b]8;;\u001b\\ tail\n","ids":true}]},
  {"name":"markdown link drops its title and unwraps angle destinations","ops":[{"op":"push","text":"[t](https://example.com \"Title text\") [s](https://example.com/s 'single') [a](<https://example.com/a b>)\n"},{"op":"equal","text":"\u001b]8;id=fx-{0};https://example.com\u001b\\\u001b[38;5;75m\u001b[4mt\u001b[24m\u001b[39m\u001b]8;;\u001b\\ \u001b]8;id=fx-{1};https://example.com/s\u001b\\\u001b[38;5;75m\u001b[4ms\u001b[24m\u001b[39m\u001b]8;;\u001b\\ \u001b]8;id=fx-{2};https://example.com/a b\u001b\\\u001b[38;5;75m\u001b[4ma\u001b[24m\u001b[39m\u001b]8;;\u001b\\\n","ids":true}]},
  {"name":"markdown link with unbalanced or spaced destination stays literal","ops":[{"op":"push","text":"[u](https://e.com/(x) [v](https://e.com/a b) [w](https://e.com \"open)\n"},{"op":"equal","text":"[u](https://e.com/(x) [v](https://e.com/a b) [w](https://e.com \"open)\n","ids":false}]},
  {"name":"markdown image renders its alt text with an image marker inside one OSC 8 scope","ops":[{"op":"push","text":"see ![architecture diagram](https://example.com/diagram.png) please\n"},{"op":"equal","text":"see \u001b]8;id=fx-{0};https://example.com/diagram.png\u001b\\\u001b[38;5;75m\u001b[4m▧ architecture diagram\u001b[24m\u001b[39m\u001b]8;;\u001b\\ please\n","ids":true}]},
  {"name":"markdown image uses a stable fallback for empty alt text","ops":[{"op":"push","text":"![](https://example.com/diagram.png)\n"},{"op":"equal","text":"\u001b]8;id=fx-{0};https://example.com/diagram.png\u001b\\\u001b[38;5;75m\u001b[4m▧ image\u001b[24m\u001b[39m\u001b]8;;\u001b\\\n","ids":true}]},
  {"name":"markdown image unescapes alt punctuation through the existing link emitter","ops":[{"op":"push","text":"![architecture \\*diagram\\*](https://example.com/diagram.png)\n"},{"op":"equal","text":"\u001b]8;id=fx-{0};https://example.com/diagram.png\u001b\\\u001b[38;5;75m\u001b[4m▧ architecture *diagram*\u001b[24m\u001b[39m\u001b]8;;\u001b\\\n","ids":true}]},
  {"name":"markdown images preserve code isolation, chunk buffering, and heading underline","ops":[{"op":"push","text":"`![literal](https://example.com/literal.png)`\n"},{"op":"equal","text":"\u001b[38;5;255m![literal](https://example.com/literal.png)\u001b[39m\n","ids":false},{"op":"absent","text":"\u001b]8;"},{"op":"clear"},{"op":"push","text":"![architecture"},{"op":"empty"},{"op":"push","text":"](https://example.com/diagram.png)\n"},{"op":"contains","text":"▧ architecture"},{"op":"clear"},{"op":"push","text":"### before ![diagram](https://example.com/diagram.png) after\n"},{"op":"equal","text":"\u001b[4mbefore \u001b]8;id=fx-{0};https://example.com/diagram.png\u001b\\\u001b[38;5;75m\u001b[4m▧ diagram\u001b[24m\u001b[39m\u001b]8;;\u001b\\\u001b[4m after\u001b[24m\n","ids":true}]},
  {"name":"bare URL is underlined and leaves sentence punctuation literal","ops":[{"op":"push","text":"visit https://example.com/docs, now\n"},{"op":"equal","text":"visit \u001b]8;id=fx-{0};https://example.com/docs\u001b\\\u001b[38;5;75m\u001b[4mhttps://example.com/docs\u001b[24m\u001b[39m\u001b]8;;\u001b\\, now\n","ids":true}]},
  {"name":"bare URL is recognized after streamed input chunks","ops":[{"op":"push","text":"visit https"},{"op":"empty"},{"op":"push","text":"://example.com/docs\n"},{"op":"equal","text":"visit \u001b]8;id=fx-{0};https://example.com/docs\u001b\\\u001b[38;5;75m\u001b[4mhttps://example.com/docs\u001b[24m\u001b[39m\u001b]8;;\u001b\\\n","ids":true}]},
  {"name":"angle autolinks use literal URI and email labels","ops":[{"op":"push","text":"see <https://example.com/docs\\_literal> and <dev@example.com> plus <git+ssh://example.com/repo>\n"},{"op":"equal","text":"see \u001b]8;id=fx-{0};https://example.com/docs\\_literal\u001b\\\u001b[38;5;75m\u001b[4mhttps://example.com/docs\\_literal\u001b[24m\u001b[39m\u001b]8;;\u001b\\ and \u001b]8;id=fx-{1};mailto:dev@example.com\u001b\\\u001b[38;5;75m\u001b[4mdev@example.com\u001b[24m\u001b[39m\u001b]8;;\u001b\\ plus \u001b]8;id=fx-{2};git+ssh://example.com/repo\u001b\\\u001b[38;5;75m\u001b[4mgit+ssh://example.com/repo\u001b[24m\u001b[39m\u001b]8;;\u001b\\\n","ids":true}]},
  {"name":"standalone URL in code is linked while excluded boundaries stay literal","ops":[{"op":"push","text":"`https://code.example` wordhttps://word.example <<https://angle.example>>\n"},{"op":"equal","text":"\u001b[38;5;255m\u001b]8;id=fx-{0};https://code.example\u001b\\https://code.example\u001b]8;;\u001b\\\u001b[39m wordhttps://word.example <<https://angle.example>>\n","ids":true}]},
  {"name":"inline code URLs keep literal bytes and trailing punctuation outside links","ops":[{"op":"push","text":"See `https://example.com/path_~*.` and `https://example.com/a\\_b`.\n"},{"op":"equal","text":"See \u001b[38;5;255m\u001b]8;id=fx-{0};https://example.com/path_~*\u001b\\https://example.com/path_~*\u001b]8;;\u001b\\.\u001b[39m and \u001b[38;5;255m\u001b]8;id=fx-{1};https://example.com/a\\_b\u001b\\https://example.com/a\\_b\u001b]8;;\u001b\\\u001b[39m.\n","ids":true}]},
  {"name":"bare URLs leave closing emphasis delimiters for the inline scanner","ops":[{"op":"push","text":"**https://bold.example** *https://italic.example* ~~https://strike.example~~ tail\n"},{"op":"equal","text":"\u001b[1m\u001b]8;id=fx-{0};https://bold.example\u001b\\\u001b[38;5;75m\u001b[4mhttps://bold.example\u001b[24m\u001b[39m\u001b]8;;\u001b\\\u001b[22m \u001b[3m\u001b]8;id=fx-{1};https://italic.example\u001b\\\u001b[38;5;75m\u001b[4mhttps://italic.example\u001b[24m\u001b[39m\u001b]8;;\u001b\\\u001b[23m \u001b[9m\u001b]8;id=fx-{2};https://strike.example\u001b\\\u001b[38;5;75m\u001b[4mhttps://strike.example\u001b[24m\u001b[39m\u001b]8;;\u001b\\\u001b[29m tail\n","ids":true}]},
  {"name":"malformed formatted link suppresses bare URL recognition","ops":[{"op":"push","text":"see [docs](https://example.com missing close\n"},{"op":"equal","text":"see [docs](https://example.com missing close\n","ids":false},{"op":"absent","text":"\u001b]8;"}]},
  {"name":"heading underline resumes after a link closes its local underline","ops":[{"op":"push","text":"### before [link](https://example.com) after\nbody\n"},{"op":"equal","text":"\u001b[4mbefore \u001b]8;id=fx-{0};https://example.com\u001b\\\u001b[38;5;75m\u001b[4mlink\u001b[24m\u001b[39m\u001b]8;;\u001b\\\u001b[4m after\u001b[24m\nbody\n","ids":true}]},
  {"name":"unmatched bracket renders literally","ops":[{"op":"push","text":"list [1, 2, 3] of items\n"},{"op":"equal","text":"list [1, 2, 3] of items\n","ids":false}]},
  {"name":"link with empty url renders literally","ops":[{"op":"push","text":"see [docs]() now\n"},{"op":"equal","text":"see [docs]() now\n","ids":false}]},
  {"name":"plain text passes through unchanged","ops":[{"op":"push","text":"hello world\n"},{"op":"equal","text":"hello world\n","ids":false}]},
  {"name":"backslash escapes keep inline punctuation literal","ops":[{"op":"push","text":"literal \\*em\\* \\*\\*bold\\*\\* \\_italic\\_ \\_\\_strong\\_\\_ \\~\\~strike\\~\\~ \\`code\\` \\[docs](https://example.com) \\\\ \\| \\! \\# \\>\n"},{"op":"equal","text":"literal *em* **bold** _italic_ __strong__ ~~strike~~ `code` [docs](https://example.com) \\ | ! # >\n","ids":false},{"op":"absent","text":"\u001b"}]},
  {"name":"backslash escapes survive heading preprocessing and code spans","ops":[{"op":"push","text":"## \\*\\*literal bold\\*\\* and `\\*code\\*`\n"},{"op":"equal","text":"\u001b[1m**literal bold** and \u001b[38;5;255m\\*code\\*\u001b[39m\u001b[22m\n","ids":false}]},
  {"name":"completed Markdown lines consume one terminal hard-break backslash","ops":[{"op":"push","text":"plain\\\n# heading\\\n- list\\\n> quote\\\ntwo\\\\\nthree\\\\\\\n"},{"op":"equal","text":"plain\n\u001b[1m\u001b[4mheading\u001b[24m\u001b[22m\n\u001b[2m• \u001b[22mlist\n\u001b[2m│ \u001b[22mquote\n\u001b[2m│ \u001b[22mtwo\\\n\u001b[2m│ \u001b[22mthree\\\n","ids":false}]},
  {"name":"link labels unescape visible punctuation","ops":[{"op":"push","text":"[docs \\*literal\\*](https://example.com)\n"},{"op":"equal","text":"\u001b]8;id=fx-{0};https://example.com\u001b\\\u001b[38;5;75m\u001b[4mdocs *literal*\u001b[24m\u001b[39m\u001b]8;;\u001b\\\n","ids":true}]},
  {"name":"bold double-asterisk wraps with ANSI","ops":[{"op":"push","text":"hi **there** friend\n"},{"op":"equal","text":"hi \u001b[1mthere\u001b[22m friend\n","ids":false}]},
  {"name":"italic single-asterisk wraps with ANSI","ops":[{"op":"push","text":"use *this* quickly\n"},{"op":"equal","text":"use \u001b[3mthis\u001b[23m quickly\n","ids":false}]},
  {"name":"underscore emphasis styles valid spans and preserves invalid markers","ops":[{"op":"push","text":"paragraph _italic_ and __bold__ with snake_case, snake__case, _ spaced_, and __ spaced__.\n"},{"op":"equal","text":"paragraph \u001b[3mitalic\u001b[23m and \u001b[1mbold\u001b[22m with snake_case, snake__case, _ spaced_, and __ spaced__.\n","ids":false}]},
  {"name":"underscore formatted bare URLs retain path underscores and matching closers","ops":[{"op":"push","text":"_https://example.com/snake_case_ tail __https://example.com/snake_case__ tail\n"},{"op":"equal","text":"\u001b[3m\u001b]8;id=fx-{0};https://example.com/snake_case\u001b\\\u001b[38;5;75m\u001b[4mhttps://example.com/snake_case\u001b[24m\u001b[39m\u001b]8;;\u001b\\\u001b[23m tail \u001b[1m\u001b]8;id=fx-{1};https://example.com/snake_case\u001b\\\u001b[38;5;75m\u001b[4mhttps://example.com/snake_case\u001b[24m\u001b[39m\u001b]8;;\u001b\\\u001b[22m tail\n","ids":true}]},
  {"name":"underscore emphasis preserves code literals and keeps unpaired markers literal","ops":[{"op":"push","text":"_unclosed\n__unclosed\n`_literal_ __literal__`\n"},{"op":"equal","text":"_unclosed\n__unclosed\n\u001b[38;5;255m_literal_ __literal__\u001b[39m\n","ids":false}]},
  {"name":"headings preserve literal underscores and suppress valid double-underscore strong markers","ops":[{"op":"push","text":"## __Strong__ snake__case __ spaced__\n"},{"op":"equal","text":"\u001b[1mStrong snake__case __ spaced__\u001b[22m\n","ids":false}]},
  {"name":"cross-form nested strong spans reassert the remaining bold style","ops":[{"op":"push","text":"**outer __inner__ suffix** __outer **inner** suffix__\n"},{"op":"equal","text":"\u001b[1mouter \u001b[1minner\u001b[22m\u001b[1m suffix\u001b[22m \u001b[1mouter \u001b[1minner\u001b[22m\u001b[1m suffix\u001b[22m\n","ids":false}]},
  {"name":"cross-form nested italic spans reassert the remaining italic style","ops":[{"op":"push","text":"*outer _inner_ suffix* _outer *inner* suffix_\n"},{"op":"equal","text":"\u001b[3mouter \u001b[3minner\u001b[23m\u001b[3m suffix\u001b[23m \u001b[3mouter \u001b[3minner\u001b[23m\u001b[3m suffix\u001b[23m\n","ids":false}]},
  {"name":"double backtick code span keeps inner backticks and trims one padding space","ops":[{"op":"push","text":"use `` a ` b `` and ``x`` here\n"},{"op":"equal","text":"use \u001b[38;5;255ma ` b\u001b[39m and \u001b[38;5;255mx\u001b[39m here\n","ids":false}]},
  {"name":"code span closes only on a backtick run of the same length","ops":[{"op":"push","text":"`a``b` and ``` lonely **bold**\n"},{"op":"equal","text":"\u001b[38;5;255ma``b\u001b[39m and ``` lonely \u001b[1mbold\u001b[22m\n","ids":false}]},
  {"name":"code span content is not entity decoded but prose is","ops":[{"op":"push","text":"a &amp; b &lt;c&gt; &quot;d&quot; &#39;e&#39; &#x2192; `&amp;` &unknown; &amp\n"},{"op":"equal","text":"a & b <c> \"d\" 'e' → \u001b[38;5;255m&amp;\u001b[39m &unknown; &amp\n","ids":false}]},
  {"name":"heading strips emphasis markers around a multi backtick code span","ops":[{"op":"push","text":"## Run ``**raw**`` now\n"},{"op":"equal","text":"\u001b[1mRun \u001b[38;5;255m**raw**\u001b[39m now\u001b[22m\n","ids":false}]},
  {"name":"inline code backticks wrap with ANSI","ops":[{"op":"push","text":"run `zig build` now\n"},{"op":"equal","text":"run \u001b[38;5;255mzig build\u001b[39m now\n","ids":false}]},
  {"name":"stray asterisk between spaces stays literal","ops":[{"op":"push","text":"3 * 5 = 15\n"},{"op":"equal","text":"3 * 5 = 15\n","ids":false}]},
  {"name":"footnote references emit dim markers and defer definitions","ops":[{"op":"push","text":"The cache is scoped to this request.[^cache]\n[^cache]: It is discarded after the request completes.\n"},{"op":"flush"},{"op":"equal","text":"The cache is scoped to this request.\u001b[2m[1]\u001b[22m\n\n\u001b[2m[1] \u001b[22mIt is discarded after the request completes.\n","ids":false}]},
  {"name":"footnotes normalize the final separator after blank source lines","ops":[{"op":"push","text":"The cache is scoped to this request.[^cache]\n\n[^cache]: It is discarded after the request completes.\n"},{"op":"flush"},{"op":"equal","text":"The cache is scoped to this request.\u001b[2m[1]\u001b[22m\n\n\u001b[2m[1] \u001b[22mIt is discarded after the request completes.\n","ids":false}]},
  {"name":"footnotes use first reference order and keep the first definition","ops":[{"op":"push","text":"[^second]: The second definition arrives first.\n[^first]: The first definition arrives second.\nFirst[^first], second[^second], and first again[^first].\n[^first]: This duplicate definition is ignored.\n"},{"op":"flush"},{"op":"equal","text":"First\u001b[2m[1]\u001b[22m, second\u001b[2m[2]\u001b[22m, and first again\u001b[2m[1]\u001b[22m.\n\n\u001b[2m[1] \u001b[22mThe first definition arrives second.\n\u001b[2m[2] \u001b[22mThe second definition arrives first.\n","ids":false}]},
  {"name":"footnote definitions format multiline bodies and retain EOF separators","ops":[{"op":"push","text":"[^cache]: First **formatted** line.\n  Second continuation line.\n\tThird continuation line.\nThe cache is scoped to this request.[^cache]"},{"op":"flush"},{"op":"equal","text":"The cache is scoped to this request.\u001b[2m[1]\u001b[22m\n\n\u001b[2m[1] \u001b[22mFirst \u001b[1mformatted\u001b[22m line.\n\u001b[2m    \u001b[22mSecond continuation line.\n\u001b[2m    \u001b[22mThird continuation line.\n","ids":false}]},
  {"name":"heading keeps inline emphasis without nested bold markers","ops":[{"op":"push","text":"# **Strong** *emphasis*\n"},{"op":"equal","text":"\u001b[1m\u001b[4mStrong \u001b[3memphasis\u001b[23m\u001b[24m\u001b[22m\n","ids":false}]},
  {"name":"hash without trailing space is literal","ops":[{"op":"push","text":"#notATag\n"},{"op":"equal","text":"#notATag\n","ids":false}]},
  {"name":"unordered list dash gets bullet","ops":[{"op":"push","text":"- first item\n"},{"op":"equal","text":"\u001b[2m• \u001b[22mfirst item\n","ids":false}]},
  {"name":"unordered list asterisk gets bullet","ops":[{"op":"push","text":"* second item\n"},{"op":"equal","text":"\u001b[2m• \u001b[22msecond item\n","ids":false}]},
  {"name":"unordered list literal bullet gets dim marker","ops":[{"op":"push","text":"• third item\n  • nested\n"},{"op":"equal","text":"\u001b[2m• \u001b[22mthird item\n  \u001b[2m• \u001b[22mnested\n","ids":false}]},
  {"name":"unordered list plus marker and tab separator get bullet","ops":[{"op":"push","text":"+ plus item\n-\ttabbed item\n+not a list\n"},{"op":"equal","text":"\u001b[2m• \u001b[22mplus item\n\u001b[2m• \u001b[22mtabbed item\n+not a list\n","ids":false}]},
  {"name":"ordered list accepts paren markers and rejects long numbers","ops":[{"op":"push","text":"1) first\n12) twelfth\n1234567890. too long\n"},{"op":"equal","text":"  \u001b[2m1)\u001b[22m first\n \u001b[2m12)\u001b[22m twelfth\n1234567890. too long\n","ids":false}]},
  {"name":"atx heading strips closing hashes and allows small indent","ops":[{"op":"push","text":"## Title ##\n   ## Indented\n## Keep#\n## Trail ##   \n    ## code\n"},{"op":"equal","text":"\u001b[1mTitle\u001b[22m\n\u001b[1mIndented\u001b[22m\n\u001b[1mKeep#\u001b[22m\n\u001b[1mTrail\u001b[22m\n    ## code\n","ids":false}]},
  {"name":"heading keeps a backslash exposed by removing closing hashes","ops":[{"op":"push","text":"## C:\\ ###\n## trailing\\\n> ## C:\\ ###\n> ## quoted\\\n"},{"op":"equal","text":"\u001b[1mC:\\\u001b[22m\n\u001b[1mtrailing\u001b[22m\n\u001b[2m│ \u001b[22m\u001b[1mC:\\\u001b[22m\n\u001b[2m│ \u001b[22m\u001b[1mquoted\u001b[22m\n","ids":false}]},
  {"name":"blockquote renders headings and list items inside the quote","ops":[{"op":"push","text":"> ## Note\n> - one\n> 2. two\n> - [x] done\n> plain\n"},{"op":"equal","text":"\u001b[2m│ \u001b[22m\u001b[1mNote\u001b[22m\n\u001b[2m│ \u001b[22m\u001b[2m• \u001b[22mone\n\u001b[2m│ \u001b[22m\u001b[2m2.\u001b[22m two\n\u001b[2m│ \u001b[22m\u001b[38;5;252m✓\u001b[39m done\n\u001b[2m│ \u001b[22mplain\n","ids":false}]},
  {"name":"ordered lists inside a quote keep their markers as written","ops":[{"op":"push","text":"> 9. nine\n>    - child\n> 10. ten\n"},{"op":"equal","text":"\u001b[2m│ \u001b[22m\u001b[2m9.\u001b[22m nine\n\u001b[2m│ \u001b[22m   \u001b[2m• \u001b[22mchild\n\u001b[2m│ \u001b[22m\u001b[2m10.\u001b[22m ten\n","ids":false}]},
  {"name":"literal bullet without trailing space stays prose","ops":[{"op":"push","text":"•item\n•\n"},{"op":"equal","text":"•item\n•\n","ids":false}]},
  {"name":"ordered list keeps number marker","ops":[{"op":"push","text":"1. step one\n"},{"op":"equal","text":"  \u001b[2m1.\u001b[22m step one\n","ids":false}]},
  {"name":"ordered list markers end in one column through 999","ops":[{"op":"push","text":"9. nine\n10. ten\n100. hundred\n1000. thousand\n"},{"op":"equal","text":"  \u001b[2m9.\u001b[22m nine\n \u001b[2m10.\u001b[22m ten\n\u001b[2m100.\u001b[22m hundred\n\u001b[2m1000.\u001b[22m thousand\n","ids":false}]},
  {"name":"content nested in an ordered item moves with its padded marker","ops":[{"op":"push","text":"1. Parent\n   - child\n   continuation\n   > quoted\n   lazy\n\n   after blank\n   1. nested\n      - grandchild\nafter list\n   indented prose\n"},{"op":"equal","text":"  \u001b[2m1.\u001b[22m Parent\n     \u001b[2m• \u001b[22mchild\n     continuation\n     \u001b[2m│ \u001b[22mquoted\n     \u001b[2m│ \u001b[22m   lazy\n\n     after blank\n       \u001b[2m1.\u001b[22m nested\n          \u001b[2m• \u001b[22mgrandchild\nafter list\n   indented prose\n","ids":false}]},
  {"name":"flushing assistant text closes open ordered items","ops":[{"op":"push","text":"1. item\n"},{"op":"flush"},{"op":"push","text":"   prose\n"},{"op":"equal","text":"  \u001b[2m1.\u001b[22m item\n   prose\n","ids":false}]},
  {"name":"task list items render static pending and completed markers","ops":[{"op":"push","text":"- [ ] pending **task**\n- [x] done\n  * [X] nested done\n- [ ]\n"},{"op":"equal","text":"\u001b[2m☐ \u001b[22mpending \u001b[1mtask\u001b[22m\n\u001b[38;5;252m✓\u001b[39m done\n  \u001b[38;5;252m✓\u001b[39m nested done\n\u001b[2m☐\u001b[22m\n","ids":false}]},
  {"name":"ordered task list items retain their number markers","ops":[{"op":"push","text":"1. [ ] first\n2. [X] done\n"},{"op":"equal","text":"  \u001b[2m1.\u001b[22m \u001b[2m☐ \u001b[22mfirst\n  \u001b[2m2.\u001b[22m \u001b[38;5;252m✓\u001b[39m done\n","ids":false}]},
  {"name":"task list prefix is retained across streamed input chunks","ops":[{"op":"push","text":"- [x]"},{"op":"empty"},{"op":"push","text":" streamed task\n"},{"op":"equal","text":"\u001b[38;5;252m✓\u001b[39m streamed task\n","ids":false}]},
  {"name":"blockquote gets a dim vertical rule and renders inline markdown","ops":[{"op":"push","text":"  > **important** note\n"},{"op":"equal","text":"  \u001b[2m│ \u001b[22m\u001b[1mimportant\u001b[22m note\n","ids":false}]},
  {"name":"lazy nested blockquote continuations retain their rules","ops":[{"op":"push","text":"> > first **quoted** line\n"},{"op":"push","text":"lazy second line\n> > explicit third line\nlazy fourth line\n\noutside\n"},{"op":"equal","text":"\u001b[2m│ \u001b[22m\u001b[2m│ \u001b[22mfirst \u001b[1mquoted\u001b[22m line\n\u001b[2m│ \u001b[22m\u001b[2m│ \u001b[22mlazy second line\n\u001b[2m│ \u001b[22m\u001b[2m│ \u001b[22mexplicit third line\n\u001b[2m│ \u001b[22m\u001b[2m│ \u001b[22mlazy fourth line\n\noutside\n","ids":false}]},
  {"name":"lazy blockquote continuations retain inline links","ops":[{"op":"push","text":"> source\nlazy [link](https://example.com/lazy)\n"},{"op":"contains","text":"\n\u001b[2m│ \u001b[22mlazy "},{"op":"contains","text":"\u001b]8;id=fx-"},{"op":"contains","text":"https://example.com/lazy"}]},
  {"name":"flushing ends lazy blockquote state","ops":[{"op":"push","text":"> quote\n"},{"op":"flush"},{"op":"push","text":"next stream\n"},{"op":"equal","text":"\u001b[2m│ \u001b[22mquote\nnext stream\n","ids":false}]},
  {"name":"nested blockquotes render every valid marker and preserve malformed inner syntax","ops":[{"op":"push","text":"  > > **deep** note\n> > > third depth\n> >\n>> compact\n> >not\n"},{"op":"equal","text":"  \u001b[2m│ \u001b[22m\u001b[2m│ \u001b[22m\u001b[1mdeep\u001b[22m note\n\u001b[2m│ \u001b[22m\u001b[2m│ \u001b[22m\u001b[2m│ \u001b[22mthird depth\n\u001b[2m│ \u001b[22m\u001b[2m│ \u001b[22m\n>> compact\n\u001b[2m│ \u001b[22m>not\n","ids":false}]},
  {"name":"nested blockquote remains buffered until its terminating newline","ops":[{"op":"push","text":"> > **chunked"},{"op":"empty"},{"op":"push","text":" nested**\n"},{"op":"equal","text":"\u001b[2m│ \u001b[22m\u001b[2m│ \u001b[22m\u001b[1mchunked nested\u001b[22m\n","ids":false}]},
  {"name":"blockquote without a marker separator stays literal","ops":[{"op":"push","text":">not a blockquote\n"},{"op":"equal","text":">not a blockquote\n","ids":false}]},
  {"name":"line intake buffers partial lines and shows standalone carriage returns as text","ops":[{"op":"push","text":">"},{"op":"empty"},{"op":"push","text":"\n"},{"op":"equal","text":"\u001b[2m│ \u001b[22m\n","ids":false},{"op":"clear"},{"op":"push","text":"**bol"},{"op":"empty"},{"op":"push","text":"d** rest\n"},{"op":"equal","text":"\u001b[1mbold\u001b[22m rest\n","ids":false},{"op":"clear"},{"op":"push","text":"run `zig"},{"op":"empty"},{"op":"push","text":" build` now\n"},{"op":"equal","text":"run \u001b[38;5;255mzig build\u001b[39m now\n","ids":false},{"op":"clear"},{"op":"push","text":"left\rright\n"},{"op":"equal","text":"left\\x0dright\n","ids":false}]},
  {"name":"flush emits pending line without newline","ops":[{"op":"push","text":"partial"},{"op":"flush"},{"op":"equal","text":"partial","ids":false}]},
  {"name":"flush keeps an unmatched emphasis opener literal","ops":[{"op":"push","text":"oops **never closed"},{"op":"flush"},{"op":"equal","text":"oops **never closed","ids":false}]},
  {"name":"flush keeps an unpaired backtick literal","ops":[{"op":"push","text":"run `zig build"},{"op":"flush"},{"op":"equal","text":"run `zig build","ids":false}]},
  {"name":"emphasis pairs by the delimiter stack and unmatched runs stay literal","ops":[{"op":"push","text":"*not a list item\n**bold** then **open\n~~gone~~ and ~~stays\na ` b **bold**\n**bold with `code` inside** *it*\n***both*** and **`code`**\nSee *italic** plain\ntext **** here **bold** and ~~~~ then ~~gone~~ and *** end\n**a __b__ c** and *x _y_ z*\nfoo*bar*baz and snake_case_name and 3 * 5 = 15\n"},{"op":"equal","text":"*not a list item\n\u001b[1mbold\u001b[22m then **open\n\u001b[9mgone\u001b[29m and ~~stays\na ` b \u001b[1mbold\u001b[22m\n\u001b[1mbold with \u001b[38;5;255mcode\u001b[39m inside\u001b[22m \u001b[3mit\u001b[23m\n\u001b[3m\u001b[1mboth\u001b[22m\u001b[23m and \u001b[1m\u001b[38;5;255mcode\u001b[39m\u001b[22m\nSee \u001b[3mitalic\u001b[23m* plain\ntext **** here \u001b[1mbold\u001b[22m and ~~~~ then \u001b[9mgone\u001b[29m and *** end\n\u001b[1ma \u001b[1mb\u001b[22m\u001b[1m c\u001b[22m and \u001b[3mx \u001b[3my\u001b[23m\u001b[3m z\u001b[23m\nfoo\u001b[3mbar\u001b[23mbaz and snake_case_name and 3 * 5 = 15\n","ids":false}]},
  {"name":"emphasis flanking reads neighbouring code points not bytes","ops":[{"op":"push","text":"aµ_b_ and xª_y_ and 〱_z_\n"},{"op":"equal","text":"aµ_b_ and xª_y_ and 〱_z_\n","ids":false},{"op":"clear"},{"op":"push","text":"a—_b_ “*q*” 中*強*調 中_強_調 **x**，\n"},{"op":"equal","text":"a—\u001b[3mb\u001b[23m “\u001b[3mq\u001b[23m” 中\u001b[3m強\u001b[23m調 中_強_調 \u001b[1mx\u001b[22m，\n","ids":false}]},
  {"name":"heading with unmatched strong marker keeps it literal","ops":[{"op":"push","text":"## 2 ** 8 and **strong** and __also__\n"},{"op":"equal","text":"\u001b[1m2 ** 8 and strong and also\u001b[22m\n","ids":false}]},
  {"name":"header with inline markdown","ops":[{"op":"push","text":"## Using `fx` in CI\n"},{"op":"equal","text":"\u001b[1mUsing \u001b[38;5;255mfx\u001b[39m in CI\u001b[22m\n","ids":false}]},
  {"name":"inline code ignores bold markers inside","ops":[{"op":"push","text":"use `**literal**` here\n"},{"op":"equal","text":"use \u001b[38;5;255m**literal**\u001b[39m here\n","ids":false}]},
  {"name":"header with nested **bold** stays fully bold across the whole line","ops":[{"op":"push","text":"## **Directory** Structure\n"},{"op":"equal","text":"\u001b[1mDirectory Structure\u001b[22m\n","ids":false}]},
  {"name":"header keeps italic and code inline","ops":[{"op":"push","text":"# *note* about `fx`\n"},{"op":"equal","text":"\u001b[1m\u001b[4m\u001b[3mnote\u001b[23m about \u001b[38;5;255mfx\u001b[39m\u001b[24m\u001b[22m\n","ids":false}]},
  {"name":"strikethrough wraps with ANSI","ops":[{"op":"push","text":"was ~~wrong~~ now right\n"},{"op":"equal","text":"was \u001b[9mwrong\u001b[29m now right\n","ids":false}]},
  {"name":"stray tildes between spaces stay literal","ops":[{"op":"push","text":"path is ~~ /tmp\n"},{"op":"equal","text":"path is ~~ /tmp\n","ids":false}]},
  {"name":"hyphen-space line is a list, not a rule","ops":[{"op":"push","text":"- item\n"},{"op":"contains","text":"•"},{"op":"absent","text":"─"}]},
  {"name":"nested unordered list preserves indent","ops":[{"op":"push","text":"  - nested item\n"},{"op":"equal","text":"  \u001b[2m• \u001b[22mnested item\n","ids":false}]},
  {"name":"nested ordered list preserves indent","ops":[{"op":"push","text":"    1. sub-step\n"},{"op":"equal","text":"      \u001b[2m1.\u001b[22m sub-step\n","ids":false}]},
];

const WRAP_FIXTURES = [
  {"name":"wrapAssistantText preserves explicit paragraph indentation","text":"1. Heading\n   alpha beta gamma delta\n\n  alpha beta gamma delta\nalpha beta gamma delta","cols":16,"expected":"1. Heading\n   alpha beta\n   gamma delta\n\n  alpha beta\n  gamma delta\nalpha beta\ngamma delta"},
  {"name":"wrapAssistantText preserves paced paragraph indentation and links","text":"\u001b[1m \u001b[0m\u001b[1m  \u001b]8;;https://example.com\u001b\\alpha beta gamma delta\u001b]8;;\u001b\\\u001b[0m","cols":16,"expected":"\u001b[1m \u001b[0m\u001b[1m  \u001b]8;;https://example.com\u001b\\alpha beta\u001b[0m\u001b]8;;\u001b\\\n   \u001b[1m\u001b]8;;https://example.com\u001b\\gamma delta\u001b]8;;\u001b\\\u001b[0m"},
  {"name":"wrapAssistantText explicit indentation respects narrow widths and wide units (1)","text":"   abcdef","cols":3,"expected":"   \nabc\ndef"},
  {"name":"wrapAssistantText explicit indentation respects narrow widths and wide units (2)","text":"  界界界","cols":4,"expected":"  界\n  界\n  界"},
  {"name":"wrapAssistantText wraps plain ascii at cols","text":"abcdefghij","cols":5,"expected":"abcde\nfghij"},
  {"name":"wrapAssistantText keeps paragraph words together and avoids a final orphan","text":"alpha beta gamma delta","cols":16,"expected":"alpha beta\ngamma delta"},
  {"name":"wrapAssistantText avoids an orphan after a fitting separator","text":"aaaa bbbb cccc dddd","cols":16,"expected":"aaaa bbbb\ncccc dddd"},
  {"name":"wrapAssistantText keeps word-aware list continuations aligned","text":"\u001b[2m• \u001b[22malpha beta gamma delta","cols":18,"expected":"\u001b[2m• \u001b[22malpha beta\n  gamma delta"},
  {"name":"wrapAssistantText repeats every styled nested blockquote rule on word-aware continuations","text":"\u001b[2m│ \u001b[22m\u001b[2m│ \u001b[22m\u001b[1malpha beta gamma delta\u001b[22m","cols":18,"expected":"\u001b[2m│ \u001b[22m\u001b[2m│ \u001b[22m\u001b[1malpha beta\u001b[0m\n\u001b[2m│ \u001b[22m\u001b[2m│ \u001b[22m\u001b[1mgamma delta\u001b[22m"},
  {"name":"wrapAssistantText repeats paced nested blockquote rules","text":"\u001b[2m│\u001b[0m\u001b[2m \u001b[0m\u001b[2m\u001b[22m\u001b[2m│\u001b[0m\u001b[2m \u001b[0m\u001b[2m\u001b[22mabcdefghijkl","cols":9,"expected":"\u001b[2m│\u001b[0m\u001b[2m \u001b[0m\u001b[2m\u001b[22m\u001b[2m│\u001b[0m\u001b[2m \u001b[0m\u001b[2m\u001b[22mabcde\n\u001b[2m│ \u001b[22m\u001b[2m│ \u001b[22mfghij\n\u001b[2m│ \u001b[22m\u001b[2m│ \u001b[22mkl"},
  {"name":"wrapAssistantText preserves bold SGR across wrap boundary","text":"\u001b[1mabcdef\u001b[22m","cols":3,"expected":"\u001b[1mabc\u001b[0m\n\u001b[1mdef\u001b[22m"},
  {"name":"wrapAssistantText preserves heading underline across wrap boundary","text":"\u001b[1m\u001b[4mabcdef\u001b[24m\u001b[22m","cols":3,"expected":"\u001b[1m\u001b[4mabc\u001b[0m\n\u001b[1m\u001b[4mdef\u001b[24m\u001b[22m"},
  {"name":"wrapAssistantText preserves an underlined OSC 8 link across a wrap","text":"\u001b]8;id=fx-1;https://example.com\u001b\\\u001b[4mabcdef\u001b[24m\u001b]8;;\u001b\\ tail","cols":3,"expected":"\u001b]8;id=fx-1;https://example.com\u001b\\\u001b[4mabc\u001b[0m\u001b]8;;\u001b\\\n\u001b[4m\u001b]8;id=fx-1;https://example.com\u001b\\def\u001b[24m\u001b]8;;\u001b\\\ntai\nl"},
  {"name":"wrapAssistantText reopens an OSC 8 link after a word-balanced wrap","text":"\u001b]8;id=fx-1;https://example.com\u001b\\\u001b[4malpha beta\u001b[24m\u001b]8;;\u001b\\","cols":6,"expected":"\u001b]8;id=fx-1;https://example.com\u001b\\\u001b[4malpha\u001b[0m\u001b]8;;\u001b\\\n\u001b[4m\u001b]8;id=fx-1;https://example.com\u001b\\beta\u001b[24m\u001b]8;;\u001b\\"},
  {"name":"wrapAssistantText honours hard newlines without extra reset","text":"ab\ncd","cols":10,"expected":"ab\ncd"},
  {"name":"wrapAssistantText with cols=0 returns empty","text":"foo","cols":0,"expected":""},
  {"name":"wrapAssistantText with empty text returns empty","text":"","cols":80,"expected":""},
  {"name":"wrapAssistantText passes non-SGR ANSI through without counting for width","text":"a\u001b[Ab","cols":2,"expected":"a\u001b[Ab"},
  {"name":"wrapAssistantText indents unordered list continuations","text":"\u001b[2m• \u001b[22mabcdefghijkl","cols":7,"expected":"\u001b[2m• \u001b[22mabcde\n  fghij\n  kl"},
  {"name":"wrapAssistantText indents paren-style ordered list continuations","text":"\u001b[2m12)\u001b[22m abcdefghij","cols":10,"expected":"\u001b[2m12)\u001b[22m abcdef\n    ghij"},
  {"name":"wrapAssistantText indents ordered and nested list continuations (1)","text":"  \u001b[2m12.\u001b[22m abcdefghij","cols":10,"expected":"  \u001b[2m12.\u001b[22m abcd\n      efgh\n      ij"},
  {"name":"wrapAssistantText indents ordered and nested list continuations (2)","text":"  \u001b[2m• \u001b[22mabcdefgh","cols":8,"expected":"  \u001b[2m• \u001b[22mabcd\n    efgh"},
  {"name":"wrapAssistantText indents dim definition continuations","text":"\u001b[2m  \u001b[22malpha beta gamma delta","cols":14,"expected":"\u001b[2m  \u001b[22malpha beta\n  gamma delta"},
  {"name":"wrapAssistantText indents dim footnote continuations","text":"\u001b[2m[1] \u001b[22mabcdefghijkl","cols":8,"expected":"\u001b[2m[1] \u001b[22mabcd\n    efgh\n    ijkl"},
  {"name":"wrapAssistantText recognizes reset-closed dim footnote prefixes","text":"\u001b[2m[1] \u001b[0mabcdefghijkl","cols":8,"expected":"\u001b[2m[1] \u001b[0mabcd\n    efgh\n    ijkl"},
  {"name":"wrapAssistantText indents pending and completed task list continuations (1)","text":"\u001b[2m☐ \u001b[22malpha beta gamma delta","cols":18,"expected":"\u001b[2m☐ \u001b[22malpha beta\n  gamma delta"},
  {"name":"wrapAssistantText indents pending and completed task list continuations (2)","text":"\u001b[38;5;252m✓\u001b[39m alpha beta gamma delta","cols":18,"expected":"\u001b[38;5;252m✓\u001b[39m alpha beta\n  gamma delta"},
  {"name":"wrapAssistantText indents pending and completed task list continuations (3)","text":"\u001b[2m12.\u001b[22m \u001b[2m☐ \u001b[22malpha beta gamma","cols":20,"expected":"\u001b[2m12.\u001b[22m \u001b[2m☐ \u001b[22malpha\n      beta gamma"},
  {"name":"wrapAssistantText indents pending and completed task list continuations (4)","text":"  \u001b[38;5;252m✓\u001b[39m abcdefghij","cols":10,"expected":"  \u001b[38;5;252m✓\u001b[39m abcdef\n    ghij"},
  {"name":"wrapAssistantText keeps styled list continuations unstyled at indentation","text":"\u001b[2m• \u001b[22m\u001b[1mabcdefghij\u001b[22m","cols":7,"expected":"\u001b[2m• \u001b[22m\u001b[1mabcde\u001b[0m\n  \u001b[1mfghij\u001b[22m"},
];

const SENTINEL = '   \n';
const ID_PATTERN = /id=fx-(\d+)/g;

const normalizeIds = (text) => {
  const ids = [...new Set([...text.matchAll(ID_PATTERN)].map((match) => Number(match[1])))].sort((a, b) => a - b);
  return text.replace(ID_PATTERN, (_, id) => `id=fx-{${id - ids[0]}}`);
};

const replay = (ops, count) => {
  md.resetLinkIds(1);
  const parser = md.createMarkdownParser();
  let out = '';
  const append = (events, flushing) => {
    for (const event of events) {
      if (event.type !== 'text') throw new Error(`unexpected ${event.type} event`);
      if (flushing && event.text.startsWith('\n\x1b[2m[') && out.length > 0) {
        out = out.replace(/\n+$/, '') + '\n\n' + event.text.slice(1);
      } else {
        out += event.text;
      }
    }
  };
  let tail = '';
  for (const op of ops.slice(0, count).filter((entry) => entry.op === 'push' || entry.op === 'flush')) {
    if (op.op === 'push') {
      tail += op.text;
    } else {
      append(parser.push(tail), false);
      tail = '';
      append(parser.flush(), true);
    }
  }
  append(parser.push(tail.slice(0, tail.lastIndexOf('\n') + 1)), false);
  append(parser.push(SENTINEL), false);
  return out.endsWith(SENTINEL) ? out.slice(0, -SENTINEL.length) : out;
};

const checkProcessorCase = (fixture) => {
  let cleared = 0;
  fixture.ops.forEach((op, index) => {
    if (op.op === 'push' || op.op === 'flush') return;
    const full = replay(fixture.ops, index);
    if (op.op === 'clear') {
      cleared = full.length;
      return;
    }
    const out = full.slice(cleared);
    if (op.op === 'equal') assert.equal(op.ids ? normalizeIds(out) : out, op.text);
    if (op.op === 'contains') assert.ok(out.includes(op.text), JSON.stringify(out));
    if (op.op === 'absent') assert.ok(!out.includes(op.text), JSON.stringify(out));
    if (op.op === 'empty') assert.equal(out, '');
  });
};

for (const fixture of PROCESSOR_FIXTURES) {
  test(`processor: ${fixture.name}`, () => checkProcessorCase(fixture));
}

for (const fixture of WRAP_FIXTURES) {
  test(`wrap: ${fixture.name}`, () => {
    assert.equal(md.wrapAnsi(fixture.text, fixture.cols), fixture.expected);
  });
}

const render = (text, cols = 80, extra = {}) => {
  md.resetLinkIds(1);
  return md.renderMarkdown(text, { cols, ...extra });
};

const eachLine = (text) => text.split('\n');

const assertFits = (text, cols) => {
  for (const line of eachLine(text)) assert.ok(md.visibleWidthIgnoringAnsi(line) <= cols, `${cols}: ${JSON.stringify(line)}`);
};

const countOf = (text, needle) => text.split(needle).length - 1;

const stripAnsi = (text) => text.replace(/\x1b\[[0-9;]*m/g, '');

const parserEvents = (source, options) => {
  const parser = md.createMarkdownParser(options);
  return [...parser.push(source), ...parser.flush()];
};

test('display width: units from the gmfx table', () => {
  const widths = [
    ['A', 1], ['界', 2], ['á', 1], ['✅', 2], ['❌', 2],
    ['☀︎', 1], ['⌚︎', 2], ['⚡︎', 2], ['☀️', 2],
    ['\u{1F44D}\u{1F3FD}', 2], ['\u{1F1FA}\u{1F1F8}', 2], ['#️⃣', 2],
    ['\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}', 2], ['\u{1F469}‍\u{1F4BB}', 2],
    ['A️', 1], ['\u{1F1E6}\u{1F1E6}', 4], ['#⃣', 1], ['\u{1F469}‍A', 3], ['a\u{1F600}b', 4],
  ];
  for (const [text, width] of widths) assert.equal(md.visibleWidth(text), width, JSON.stringify(text));
});

test('display width: unit spans are exact and reject lookalikes', () => {
  const whole = ['A', '界', '✅', '☀︎', '⌚︎', '☀️', '\u{1F44D}\u{1F3FD}', '\u{1F1FA}\u{1F1F8}', '#️⃣', '\u{1F469}‍\u{1F4BB}'];
  for (const text of whole) assert.equal(md.displayUnitAt(text, 0).len, text.length, JSON.stringify(text));
  assert.deepEqual(md.displayUnitAt('', 0), { len: 0, width: 0 });
  assert.deepEqual(md.displayUnitAt('A️', 0), { len: 1, width: 1 });
  assert.equal(md.displayUnitAt('\u{1F1E6}\u{1F1E6}', 0).len, 2);
  assert.equal(md.displayUnitAt('#⃣', 0).len, 1);
  assert.equal(md.displayUnitAt('\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}', 0).len, 2);
  assert.equal(md.displayUnitAt('\u{1F469}‍A', 0).len, 2);
  [...'0123456789#*'].forEach((char, index, chars) => assert.deepEqual(md.displayUnitAt(chars.join(''), index), { len: 1, width: 1 }));
});

test('display width: rune classes', () => {
  assert.equal(md.visibleWidth('\u0000'), 0);
  assert.equal(md.visibleWidth('\u0007'), 0);
  assert.equal(md.visibleWidth('\u001b'), 0);
  assert.equal(md.visibleWidth('\u0080'), 0);
  assert.equal(md.visibleWidth('\u009f'), 0);
  assert.equal(md.visibleWidth('́'), 0);
  assert.equal(md.visibleWidth('᪰'), 0);
  assert.equal(md.visibleWidth('一'), 2);
  assert.equal(md.visibleWidth('\u{1f600}'), 2);
  assert.equal(md.visibleWidth('ｦ'), 1);
  assert.equal(md.visibleWidth('a'), 1);
  assert.equal(md.visibleWidth(' '), 1);
  assert.equal(md.visibleWidth('\t'), 0);
});

test('display width: every RGI emoji sequence is two cells wide', () => {
  const samples = [
    '\u{1F600}', '\u{1F44D}\u{1F3FD}', '\u{1F468}‍\u{1F469}‍\u{1F467}‍\u{1F466}', '\u{1F1EF}\u{1F1F5}',
    '\u{1F3F3}️‍\u{1F308}', '\u{1F9D1}\u{1F3FB}‍\u{1F91D}‍\u{1F9D1}\u{1F3FF}', '1️⃣', '❤️',
  ];
  for (const sample of samples) {
    assert.ok(/^\p{RGI_Emoji}$/v.test(sample));
    assert.equal(md.visibleWidth(sample), 2, JSON.stringify(sample));
    assert.equal(md.displayUnitAt(sample, 0).len, sample.length);
  }
});

test('display width: visibleWidthIgnoringAnsi skips CSI and OSC sequences', () => {
  assert.equal(md.visibleWidthIgnoringAnsi('\x1b[1mhello\x1b[22m'), 5);
  assert.equal(md.visibleWidthIgnoringAnsi('\x1b[48;5;236mfoo\x1b[49m'), 3);
  assert.equal(md.visibleWidthIgnoringAnsi('\x1b[1mEnfoque\x1b[22m'), 7);
  assert.equal(md.visibleWidthIgnoringAnsi('\x1b]8;;file:///x\x1b\\body'), 4);
});

test('display width: ansiSequenceEnd boundaries', () => {
  assert.equal(md.ansiSequenceEnd('\x1b[m', 0), 3);
  assert.equal(md.ansiSequenceEnd('\x1b[1;31m', 0), 7);
  assert.equal(md.ansiSequenceEnd('\x1b[K', 0), 3);
  assert.equal(md.ansiSequenceEnd('\x1b[', 0), 2);
  assert.equal(md.ansiSequenceEnd('\x1b]8;;url\x07', 0), 9);
  assert.equal(md.ansiSequenceEnd('\x1b]8;;url\x1b\\', 0), 10);
  assert.equal(md.ansiSequenceEnd('\x1b]8;;url', 0), 8);
  assert.equal(md.ansiSequenceEnd('\x1bA', 0), 2);
  assert.equal(md.ansiSequenceEnd('\x1b', 0), 1);
  assert.equal(md.ansiSequenceEnd('\x1b]8;;file:///x\x1b\\body', 0), 16);
});

test('display width: prefixByWidth keeps display units whole', () => {
  assert.equal(md.prefixByWidth('a\u{1F600}b', 2), 'a');
  assert.equal(md.prefixByWidth('a\u{1F600}b', 3), 'a\u{1F600}');
  assert.equal(md.prefixByWidth('ab', 0), '');
  assert.equal(md.prefixByWidth('ab', 1), 'a');
  assert.equal(md.prefixByWidth('ab', 100), 'ab');
  const sequence = '\u{1F44D}\u{1F3FD}';
  assert.equal(md.prefixByWidth(`a${sequence}b`, 2), 'a');
  assert.equal(md.prefixByWidth(`a${sequence}b`, 3), `a${sequence}`);
  const styled = `\x1b[31m${sequence}\x1b[0m`;
  assert.equal(md.prefixByWidthIgnoringAnsi(styled, 2), styled);
  assert.equal(md.prefixByWidthIgnoringAnsi('\x1b[31mhello\x1b[0m', 0), '');
  const link = '\x1b]8;;file:///x\x1b\\ab\x1b]8;;\x1b\\';
  assert.equal(md.visibleWidthIgnoringAnsi(md.prefixByWidthIgnoringAnsi(link, 2)), 2);
  assert.ok(md.prefixByWidthIgnoringAnsi(link, 2).includes('\x1b]8;;file:///x\x1b\\'));
});

test('display width: wrapCutIgnoringAnsi prefers the last space inside the budget', () => {
  assert.equal(md.wrapCutIgnoringAnsi('aaaa bbbb cccc', 10), 'aaaa bbbb');
  assert.equal(md.wrapCutIgnoringAnsi('aaaaabbbbbcc', 5), 'aaaaa');
  assert.equal(md.wrapCutIgnoringAnsi(' abcd', 2), ' a');
  assert.equal(md.wrapCutIgnoringAnsi('aaaa bbbb cccc', 20), 'aaaa bbbb cccc');
  assert.equal(md.wrapCutIgnoringAnsi('\x1b[31maaaa bbbb\x1b[0m', 6), '\x1b[31maaaa');
  assert.equal(md.wrapCutIgnoringAnsi('see \x1b]8;id=1;https://x.io/a b\x1b\\docs more', 8), 'see');
});

test('display width: wrap and tab stop arithmetic', () => {
  assert.equal(md.shouldWrapAt(10, 1, 10), false);
  assert.equal(md.shouldWrapAt(10, 2, 10), true);
  assert.equal(md.shouldWrapAt(1, 1, 1), false);
  assert.equal(md.shouldWrapAt(1, 2, 1), true);
  assert.equal(md.shouldWrapAt(65535, 2, 65535), true);
  for (let cols = 2; cols <= 256; cols += 1) {
    assert.equal(md.shouldWrapAt(cols, 1, cols), false);
    assert.equal(md.shouldWrapAt(cols, 1, cols - 1), true);
  }
  assert.equal(md.nextTabStopColumn(1, 80), 9);
  assert.equal(md.nextTabStopColumn(8, 80), 9);
  assert.equal(md.nextTabStopColumn(9, 80), 17);
  assert.equal(md.nextTabStopColumn(1, 8), 8);
  assert.equal(md.nextTabStopColumn(10, 10), 10);
  assert.equal(md.nextTabStopColumn(11, 10), 10);
  assert.equal(md.nextTabStopColumn(65535, 65535), 65535);
});

test('gutter width follows the column count', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 80].map(md.gutterWidth), [0, 0, 1, 2, 2, 2]);
});

test('assistant prose is indented by the two column gutter', () => {
  assert.equal(render('assistant response'), '  assistant response');
  assert.equal(render('ab', 2), ' a\n b');
});

test('the gutter stays outside styled prose when it wraps', () => {
  assert.equal(render('**abcdef**', 5), '  \x1b[1mabc\x1b[0m\n  \x1b[1mdef\x1b[22m');
  assert.equal(md.wrapProse('\x1b[1mfirst\nsecond\x1b[22m', 20, 2), '  \x1b[1mfirst\x1b[0m\n  \x1b[1msecond\x1b[22m');
  assert.equal(md.wrapProse('\x1b[38;5;247mabcdef\x1b[39m', 5, 2), '  \x1b[38;5;247mabc\x1b[0m\n  \x1b[38;5;247mdef\x1b[39m');
});

test('the gutter stays outside an OSC 8 link when it wraps', () => {
  const link = '\x1b]8;id=fx-1;https://example.com\x1b\\\x1b[4mabcdef\x1b[24m\x1b]8;;\x1b\\';
  const out = md.wrapProse(link, 5, 2);
  assert.ok(out.startsWith('  \x1b[4m\x1b]8;id=fx-1;https://example.com\x1b\\abc'));
  assert.ok(out.includes('\x1b[0m\x1b]8;;\x1b\\\n  \x1b[4m\x1b]8;id=fx-1'));
});

test('setext headings keep their styles through narrow wrapping', () => {
  const source = '\x1b[1m\x1b[4mSetext H1 heading that wraps across narrow terminal rows\x1b[24m\x1b[22m\n\x1b[1mSetext H2 heading that also wraps across narrow terminal rows\x1b[22m';
  const out = md.wrapProse(source, 18, 2);
  assert.ok(out.startsWith('  \x1b[1m\x1b[4m'));
  assert.ok(out.includes('\x1b[24m\x1b[22m'));
  assert.ok(out.includes('\x1b[1mSetext H2'));
  for (const line of eachLine(out)) {
    assert.ok(line.startsWith('  '));
    assert.ok(md.visibleWidthIgnoringAnsi(line) <= 18);
  }
});

test('a rendered setext heading wraps inside the gutter', () => {
  const out = render('Setext H1 heading that wraps across narrow terminal rows\n===\n', 18);
  assert.ok(out.startsWith('  \x1b[1m\x1b[4m'));
  assertFits(out, 18);
});

test('an inline image label reflows at narrow widths', () => {
  const source = '![architecture diagram with a deliberately long label](https://example.com/diagram.png) trailing prose\n';
  for (const cols of [1, 2, 3, 32, 120]) {
    const out = render(source, cols);
    assertFits(out, cols);
    assert.ok(out.includes('▧'));
    if (cols >= 32) assert.ok(out.includes('trailing prose'));
  }
});

test('narrow CJK and emoji prose stays inside the gutter', () => {
  for (let cols = 1; cols <= 5; cols += 1) {
    const out = render('漢\u{1f600}\n', cols);
    assertFits(out, cols);
    assert.ok(!out.endsWith(cols >= 3 ? '\n  ' : '\n '));
    if (cols <= 3) {
      assert.equal(countOf(out, '?'), 2);
      assert.ok(!out.includes('漢'));
      assert.ok(!out.includes('\u{1f600}'));
    }
  }
  assert.equal(render('漢\u{1f600}', 5), '  漢\n  \u{1f600}');
});

test('leading newlines and trailing newlines never reach the output', () => {
  assert.equal(render('\n\nassistant paragraph\n\n'), '  assistant paragraph');
  assert.equal(render(''), '');
  assert.equal(render('   \n\n'), '');
});

test('blocks are separated by one blank line', () => {
  assert.equal(render('one\n\n---\n\ntwo\n', 10), '  one\n\n  \x1b[2m────────\x1b[22m\n\n  two');
});

test('semantic table and code rows are indented', () => {
  const source = '| Name | Status |\n|------|--------|\n| api | Complete |\n\n```zig\nconst value = 1;\n```\n';
  const out = render(source);
  assert.ok(out.startsWith('  ┌'));
  assert.ok(out.includes('\n  │'));
  assert.ok(out.includes('\n\n  \x1b[2m─ zig'));
  for (let cols = 1; cols <= 5; cols += 1) {
    const narrow = render(source, cols);
    assertFits(narrow, cols);
    assert.ok(!narrow.endsWith(cols >= 3 ? '\n  ' : '\n '));
  }
});

test('a table sits between the prose that surrounds it', () => {
  const out = render('Before table.\n\n| Name | Count |\n|------|------:|\n| api | 7 |\n\nAfter table.\n');
  assert.ok(out.indexOf('Before table.') < out.indexOf('Name'));
  assert.ok(out.indexOf('Name') < out.indexOf('After table.'));
  assert.equal(
    out,
    '  Before table.\n\n  ┌──────┬───────┐\n  │ \x1b[1mName\x1b[22m │ \x1b[1mCount\x1b[22m │\n  ├──────┼───────┤\n  │ api  │     7 │\n  └──────┴───────┘\n\n  After table.',
  );
});

test('a thematic rule fills the assistant content width', () => {
  assert.equal(render('---', 0), '');
  for (const cols of [1, 2, 3, 48, 120]) {
    const out = render('---', cols);
    assert.equal(eachLine(out).length, 1);
    assert.equal(md.visibleWidthIgnoringAnsi(out), cols);
    assert.ok(out.endsWith('\x1b[22m'));
    assert.equal(countOf(out, '─'), cols - md.gutterWidth(cols));
  }
});

test('a table header reasserts bold after an inline strong span', () => {
  const out = render('| prefix __strong__ suffix |\n|------|\n| value |\n');
  assert.ok(out.includes('\x1b[1mprefix \x1b[1mstrong\x1b[22m\x1b[1m suffix\x1b[22m'));
});

const DECISION_TABLE =
  '| # | Choice | Direct consequences |\n' +
  '|---|--------|---------------------|\n' +
  '| 1 | **Change:** on reopen, an unfinished turn gets `turn_interrupted{reason: crash}`; it\'s never cut | `recovery.json` and `recovery.asked` go away. The adapter handles a turn that ends in a tool call with no result |\n' +
  '| 8 | **Keep:** forks start only at turn boundaries (or turn 0) | Mid-turn forks deferred |\n';

const gridLines = (out, cols) => {
  const lines = out.replace(/\n+$/, '').split('\n').map((line) => line.slice(2));
  const width = md.visibleWidthIgnoringAnsi(lines[0]);
  for (const line of lines) {
    assert.ok(md.visibleWidthIgnoringAnsi(line) <= cols - 2, JSON.stringify(line));
    assert.equal(md.visibleWidthIgnoringAnsi(line), width);
  }
  return lines;
};

test('a table wraps long cells inside the grid instead of stacking fields', () => {
  const out = render(DECISION_TABLE, 102);
  const lines = gridLines(out, 102);
  assert.ok(out.startsWith('  ┌───┬'));
  assert.ok(!out.includes('Choice: '));
  assert.ok(!out.includes('#: '));
  assert.ok(lines.length > 7);
  assert.ok(out.includes('\n  │ 1 │ '));
  assert.ok(out.includes('\n  │   │ '));
  assert.ok(out.includes('\n  │ 8 │ '));
  for (const word of ['unfinished', 'turn_interrupted{reason:', 'recovery.asked', 'boundaries', 'consequences']) assert.ok(out.includes(word), word);
});

test('a table keeps a grid at every width that fits its minimum columns', () => {
  for (let width = 5; width <= 123; width += 1) {
    const out = render(DECISION_TABLE, width);
    const grid = out.includes('┬');
    assert.equal(grid, width - 2 >= 17, String(width));
    assertFits(out, width);
    if (grid) gridLines(out, width);
  }
});

test('table cell styles close and reopen across wrapped lines', () => {
  const source =
    '| Name | Notes |\n|------|-------|\n| api | see `alpha beta gamma delta` and [the project documentation](https://example.com/docs) or [spaced reference](<https://example.com/a b>) now |\n';
  const out = render(source, 32);
  const lines = gridLines(out, 32);
  assert.ok(lines.length > 5);
  for (const line of lines) {
    let open = 0;
    let link = false;
    for (const sequence of line.matchAll(/\x1b\[([0-9;]*)m|\x1b\]8;[^;]*;([^\x1b]*)\x1b\\/g)) {
      if (sequence[2] !== undefined) link = sequence[2].length > 0;
      else open = sequence[1] === '0' ? 0 : open;
    }
    assert.equal(link, false, JSON.stringify(line));
    assert.equal(open, 0, JSON.stringify(line));
  }
});

test('Unicode display units stay atomic in narrow vertical tables', () => {
  const sequences = [
    '☀️', '⌚︎', '\u{1F44D}\u{1F3FD}', '\u{1F1FA}\u{1F1F8}', '#️⃣',
    '\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}', '\u{1F469}‍\u{1F4BB}',
  ];
  for (const sequence of sequences) {
    const out = render(`| S |\n|---|\n| ${sequence} |\n`, 5);
    assert.ok(!out.includes(sequence));
    assert.ok(out.includes('?'));
    assertFits(out, 5);
    assert.equal(out, out.toWellFormed());
  }
});

test('code block frame: language header and closing rule', () => {
  assert.equal(render('```zig\nx\n```', 80), '  \x1b[2m─ zig ─\x1b[22m\n  x\n  \x1b[2m───────\x1b[22m');
  assert.equal(render('```\nx\n```', 80), '  \x1b[2m──────\x1b[22m\n  x\n  \x1b[2m──────\x1b[22m');
  assert.equal(render('```typescript\nx\n```', 10), '  \x1b[2m─ type ─\x1b[22m\n  x\n  \x1b[2m────────\x1b[22m');
  assert.equal(render('```漢\nx\n```', 8), '  \x1b[2m─ 漢 ─\x1b[22m\n  x\n  \x1b[2m──────\x1b[22m');
});

test('code block rows never exceed the width at any column count', () => {
  for (let cols = 1; cols <= 80; cols += 1) {
    assertFits(render('```Zig\n  const value = "ready"; // comment 漢\n```', cols), cols);
  }
});

test('code block highlighting by label and by inference', () => {
  assert.ok(render('```Zig\nconst value = 1;\n```').includes('\x1b[38;5;252mconst\x1b[39m'));
  const python = render('```python\ndef ready():\n    return True\n```');
  assert.ok(python.includes('\x1b[2m─ python ─'));
  assert.ok(python.includes('\x1b[38;5;252mdef\x1b[39m'));
  assert.ok(!render('```brainfuck\n+++\n```').includes('\x1b[38;5;'));
  const light = render('```zig\nconst value = "ready"; // comment\n```', 80, { light: true });
  assert.ok(light.includes('\x1b[38;5;238mconst\x1b[39m'));
  assert.ok(light.includes('\x1b[38;5;241m"ready"\x1b[39m'));
  assert.ok(light.includes('\x1b[38;5;243m// comment\x1b[39m'));

  const ts = render('```\nconst hook = await resumeHook(token, { cleanup: true } as CleanupSignal);\n```', 100);
  assert.ok(ts.includes('\x1b[2m─ ts ─'));
  assert.ok(ts.includes('\x1b[38;5;252mconst\x1b[39m'));
  assert.ok(ts.includes('\x1b[38;5;252mawait\x1b[39m'));
  const json = render('```\n{"ready": true}\n```', 100);
  assert.ok(json.includes('\x1b[2m─ json ─'));
  assert.ok(json.includes('\x1b[38;5;250m"ready"\x1b[39m'));
  const ambiguous = render('```\nconst value = 1;\n```', 100);
  assert.ok(!ambiguous.includes('\x1b[2mts\x1b[22m'));
  assert.ok(!ambiguous.includes('\x1b[38;5;'));
  const unknown = render('```brainfuck\nconst hook = await resumeHook(token, { cleanup: true } as CleanupSignal);\n```', 100);
  assert.ok(unknown.includes('\x1b[2m─ brainfuck ─'));
  assert.ok(!unknown.includes('\x1b[38;5;'));
});

test('unboxed code rows keep fallback color inside narrow widths', () => {
  const out = render('```zig\n //abcdefghijklmnop漢\n```', 6);
  assertFits(out, 6);
  assert.ok(out.includes('漢'));
});

test('code language resolution and inference', () => {
  assert.equal(md.resolveCodeLanguage('JS').label, 'ts');
  assert.equal(md.resolveCodeLanguage('makefile').label, 'make');
  assert.equal(md.resolveCodeLanguage('c++').label, 'cpp');
  assert.equal(md.resolveCodeLanguage('shellscript').label, 'sh');
  assert.equal(md.resolveCodeLanguage('Zig').label, 'zig');
  assert.equal(md.resolveCodeLanguage('brainfuck'), null);
  const inferred = [
    ['{"ready": true}', 'json'],
    ['#!/usr/bin/env bash\necho ready', 'sh'],
    ['def render(value):\n    return value', 'python'],
    ['SELECT id FROM users', 'sql'],
    ['FROM alpine:3.20\nRUN echo ready', 'dockerfile'],
    ['package main\nfunc main() {}', 'go'],
    ['fn main() { println!("ready"); }', 'rust'],
    ['--- a/main.zig\n+++ b/main.zig\n@@ -1 +1 @@\n-old\n+new', 'diff'],
    ['{ cleanup: true } as CleanupSignal', 'ts'],
  ];
  for (const [source, label] of inferred) assert.equal(md.inferCodeLanguage(source).label, label, source);
  for (const source of ['const value = 1;', 'title: ready', '{ cleanup: true } as cleanupSignal']) assert.equal(md.inferCodeLanguage(source), null, source);
});

const HIGHLIGHT_CASES = [
  ['zig', 'pub fn main() void { return; }'], ['ts', 'const ready = true;'], ['json', '{"ready": true}'],
  ['sh', 'if true; then echo "ready"; fi'], ['python', 'def ready(): return True'], ['yaml', 'ready: true # comment'],
  ['toml', 'ready = true # comment'], ['sql', 'SELECT id FROM users'], ['dockerfile', 'FROM alpine:3.20'],
  ['rust', 'fn main() { let ready = true; }'], ['go', 'package main\nfunc main() {}'], ['c', 'int main(void) { return 0; }'],
  ['cpp', 'class Ready { public: bool value = true; };'], ['csharp', 'public class Ready { }'], ['java', 'public class Ready { }'],
  ['kotlin', 'fun ready(): Boolean = true'], ['php', '<?php function ready() { return true; }'], ['ruby', 'def ready\n  true\nend'],
  ['swift', 'func ready() -> Bool { true }'], ['powershell', 'Function Ready { return $true }'], ['lua', 'local ready = true'],
  ['html', '<main class="ready"></main>'], ['xml', '<?xml version="1.0"?>'], ['css', '.ready { color: red; }'],
  ['hcl', 'resource "ready" "main" {}'],
];

test('every registered profile highlights representative source', () => {
  for (const [label, source] of HIGHLIGHT_CASES) {
    const styled = md.highlightCode(source, label);
    assert.equal(stripAnsi(styled), source, label);
    assert.ok(styled.includes('\x1b[38;5;'), label);
  }
});

test('supported source gains balanced colors without changing code bytes', () => {
  const source = 'const value = "const"; // return\n';
  const styled = md.highlightCode(source, 'zig');
  assert.equal(stripAnsi(styled), source);
  assert.equal(countOf(styled, '\x1b[38;5;'), countOf(styled, '\x1b[39m'));
  assert.equal(countOf(styled, '\x1b[38;5;252mconst'), 1);
  assert.ok(styled.includes('\x1b[38;5;250m"const"\x1b[39m'));
  assert.ok(!styled.includes('\x1b[38;5;252mreturn'));
});

test('the light syntax palette is readable and balanced', () => {
  const source = 'const value = "ready"; // comment\n';
  const styled = md.highlightCode(source, 'zig', { light: true });
  assert.equal(stripAnsi(styled), source);
  assert.ok(styled.includes('\x1b[38;5;238mconst\x1b[39m'));
  assert.ok(styled.includes('\x1b[38;5;241m"ready"\x1b[39m'));
  assert.ok(styled.includes('\x1b[38;5;243m// comment\x1b[39m'));
  assert.equal(countOf(styled, '\x1b[38;5;'), countOf(styled, '\x1b[39m'));
});

test('profiles use configured block comments and case-insensitive keywords', () => {
  assert.ok(md.highlightCode('/* comment */', 'css').includes('\x1b[38;5;245m/* comment */\x1b[39m'));
  assert.ok(md.highlightCode('SELECT id FROM users', 'sql').includes('\x1b[38;5;252mSELECT\x1b[39m'));
  assert.ok(md.highlightCode('<!-- note -->', 'html').includes('\x1b[38;5;245m<!-- note -->\x1b[39m'));
});

test('a base style wraps the span and restores after each token', () => {
  const styled = md.highlightCode("echo 'hi there' 42", 'sh', { base: '<base>' });
  assert.ok(styled.startsWith('<base>\x1b[38;5;252mecho\x1b[39m<base> '));
  assert.ok(styled.includes("\x1b[38;5;250m'hi there'\x1b[39m<base>"));
  assert.ok(styled.endsWith('<base> 42'));
});

test('shell operators and variables take the keyword color', () => {
  const styled = md.highlightCode('cd /tmp && echo $HOME | head -2 > out; echo $? # done', 'sh');
  for (const token of ['&&', '|', '>', ';', '$HOME', '$?']) assert.ok(styled.includes(`\x1b[38;5;252m${token}\x1b[39m`), token);
  assert.ok(styled.includes('\x1b[38;5;245m# done\x1b[39m'));
  assert.ok(styled.includes('\x1b[38;5;250m-2\x1b[39m'));
  assert.ok(md.highlightCode("echo '$HOME'", 'sh').includes("\x1b[38;5;250m'$HOME'\x1b[39m"));
  assert.equal(md.highlightCode('a < b', 'zig'), 'a < b');
});

test('digit runs glued to words by a dash stay plain', () => {
  const styled = md.highlightCode('cd build-20260918 && head -80 2>/dev/null', 'sh');
  assert.ok(styled.includes('build-20260918'));
  assert.ok(styled.includes('/dev/null'));
  assert.ok(styled.includes('\x1b[38;5;250m-80\x1b[39m'));
  assert.ok(styled.includes('\x1b[38;5;250m2\x1b[39m'));
});

test('dash flags color as units only at word boundaries', () => {
  const styled = md.highlightCode('tail -8 --json && cat - < in', 'sh');
  assert.ok(styled.includes('\x1b[38;5;250m-8\x1b[39m'));
  assert.ok(styled.includes('\x1b[38;5;250m--json\x1b[39m'));
  assert.ok(styled.includes('\x1b[38;5;252mcat\x1b[39m - \x1b[38;5;252m<\x1b[39m in'));
  assert.ok(md.highlightCode('echo x | head -1', 'sh').includes('\x1b[38;5;250m-1\x1b[39m'));
  assert.equal(md.highlightCode('a - b', 'zig'), 'a - b');
});

test('command position colors any command word and only command words', () => {
  const styled = md.highlightCode('gh run list | xargs echo > out.txt', 'sh');
  assert.ok(styled.includes('\x1b[38;5;252mgh\x1b[39m'));
  assert.ok(styled.includes('\x1b[38;5;252mxargs\x1b[39m'));
  assert.ok(styled.includes(' echo \x1b[38;5;252m>\x1b[39m out.txt'));
  const chain = md.highlightCode('if cd /x; then echo hi; fi', 'sh');
  for (const word of ['if', 'cd', 'then', 'echo', 'fi']) assert.ok(chain.includes(`\x1b[38;5;252m${word}\x1b[39m`), word);
});

test('bare number arguments stay plain but redirect fds color', () => {
  const styled = md.highlightCode('sleep 5; exit 7 2>&1', 'sh');
  assert.ok(styled.includes(' 5'));
  assert.ok(styled.includes(' 7 '));
  assert.ok(styled.includes('\x1b[38;5;250m2\x1b[39m'));
  assert.ok(styled.includes('\x1b[38;5;250m1\x1b[39m'));
});

test('braced variables, tildes, globs and substitution parse like the grammar', () => {
  const styled = md.highlightCode('cp ${SRC}/*.log ~/out && echo $(date +%F)', 'sh');
  for (const token of ['${SRC}', '*', '$(', 'date']) assert.ok(styled.includes(`\x1b[38;5;252m${token}\x1b[39m`), token);
  assert.ok(styled.includes('\x1b[38;5;252m~\x1b[39m/out'));
  const ticks = md.highlightCode('echo `uname -s`', 'sh');
  assert.ok(ticks.includes('`\x1b[38;5;252muname\x1b[39m'));
  assert.ok(ticks.includes('\x1b[38;5;250m-s\x1b[39m'));
});

test('double quotes interpolate variables inside the string color', () => {
  const styled = md.highlightCode('echo "hi $USER from ${HOME}"', 'sh');
  assert.ok(styled.includes('\x1b[38;5;250m"hi \x1b[39m'));
  assert.ok(styled.includes('\x1b[38;5;252m$USER\x1b[39m'));
  assert.ok(styled.includes('\x1b[38;5;252m${HOME}\x1b[39m'));
  assert.ok(md.highlightCode("echo '$USER'", 'sh').includes("\x1b[38;5;250m'$USER'\x1b[39m"));
});

test('diff lines paint with the caller marker colors', () => {
  const patch = 'diff --git a/f b/f\nindex 111..222 100644\n--- a/f\n+++ b/f\n@@ -1,2 +1,2 @@\n-old line\n+new line\n context';
  const styled = md.highlightCode(patch, 'diff', { diffAdded: '<added>', diffRemoved: '<removed>' });
  assert.ok(styled.includes('<added>+new line'));
  assert.ok(styled.includes('<removed>-old line'));
  assert.ok(styled.includes('\x1b[38;5;252m@@ -1,2 +1,2 @@\x1b[39m'));
  assert.ok(styled.includes('\x1b[38;5;245m--- a/f\x1b[39m'));
  assert.ok(styled.includes('\x1b[38;5;245mdiff --git a/f b/f\x1b[39m'));
  assert.ok(styled.includes('\n context'));
});

test('text blocks stay byte-identical and markdown colors inline code', () => {
  const text = 'plain prose with 42 numbers and # no comment';
  assert.equal(md.highlightCode(text, 'text'), text);
  assert.ok(md.highlightCode('run `fx upgrade` to update', 'md').includes('\x1b[38;5;250m`fx upgrade`\x1b[39m'));
});

test('parser: setext headings, rules and held candidate lines', () => {
  const parser = md.createMarkdownParser();
  assert.deepEqual(parser.push('Workspace *overview*\n===\nInstallation **guide**\n---\n'), [
    { type: 'text', text: '\x1b[1m\x1b[4mWorkspace \x1b[3moverview\x1b[23m\x1b[24m\x1b[22m\n\x1b[1mInstallation guide\x1b[22m\n' },
  ]);
  assert.deepEqual(parser.push('\n---\n'), [{ type: 'text', text: '\n' }, { type: 'rule' }]);
  assert.deepEqual(parser.flush(), []);
});

test('parser: indented code keeps literal markdown and drops four columns', () => {
  const events = parserEvents('\n    | literal | pipe |\n    ```zig\n    const value = **1**;\n        nested\nplain text\n');
  assert.deepEqual(events, [
    { type: 'text', text: '\n' },
    { type: 'code', language: '', code: '| literal | pipe |\n```zig\nconst value = **1**;\n    nested\n' },
    { type: 'text', text: 'plain text\n' },
  ]);
});

test('parser: code inside lists and literal footnote candidates become code events', () => {
  assert.deepEqual(parserEvents('\\[^escaped] `[^code]` [^] [^missing]:\n\n    [^block]: literal code\n'), [
    { type: 'text', text: '[^escaped] \x1b[38;5;255m[^code]\x1b[39m [^] [^missing]:\n\n' },
    { type: 'code', language: '', code: '[^block]: literal code\n' },
  ]);
  assert.deepEqual(parserEvents('1. step\n   ```sh\n   ls -la\n     nested\n   ```\n- next\n'), [
    { type: 'text', text: '  \x1b[2m1.\x1b[22m step\n' },
    { type: 'code', language: 'sh', code: 'ls -la\n  nested\n' },
    { type: 'text', text: '\x1b[2m• \x1b[22mnext\n' },
  ]);
  assert.deepEqual(parserEvents('1. item\n\t```\n\tcode\n\t```\n\tprose after\n'), [
    { type: 'text', text: '  \x1b[2m1.\x1b[22m item\n' },
    { type: 'code', language: '', code: 'code\n' },
    { type: 'text', text: '\tprose after\n' },
  ]);
  assert.deepEqual(parserEvents('    + value\n    second\ntext\n- a\n    + nested\n'), [
    { type: 'code', language: '', code: '+ value\nsecond\n' },
    { type: 'text', text: 'text\n\x1b[2m• \x1b[22ma\n    \x1b[2m• \x1b[22mnested\n' },
  ]);
  assert.deepEqual(parserEvents('- [x]done\n- [-] unsupported\n- [ ]pending\nordinary [x] prose\n```text\n- [x] literal code\n```\n'), [
    { type: 'text', text: '\x1b[2m• \x1b[22m[x]done\n\x1b[2m• \x1b[22m[-] unsupported\n\x1b[2m• \x1b[22m[ ]pending\nordinary [x] prose\n' },
    { type: 'code', language: 'text', code: '- [x] literal code\n' },
  ]);
});

test('parser: fenced code and tables become structural events', () => {
  assert.deepEqual(parserEvents('```zig\nconst a = 1;\n```\n'), [{ type: 'code', language: 'zig', code: 'const a = 1;\n' }]);
  assert.deepEqual(parserEvents('| a | b |\n|---|--:|\n| 1 | 2 |\n'), [
    { type: 'table', table: { rows: [['a', 'b'], ['1', '2']], alignments: ['left', 'right'], columnCount: 2 } },
  ]);
});

test('link ids are module-global, start at one and can be reset', () => {
  md.resetLinkIds(1);
  const first = md.renderMarkdown('[a](https://example.com) [b](https://example.com/b)', { cols: 80 });
  assert.ok(first.includes('id=fx-1;https://example.com\x1b\\'));
  assert.ok(first.includes('id=fx-2;https://example.com/b\x1b\\'));
  const second = md.renderMarkdown('[c](https://example.com/c)', { cols: 80 });
  assert.ok(second.includes('id=fx-3;'));
  md.resetLinkIds(1);
  assert.ok(md.renderMarkdown('[c](https://example.com/c)', { cols: 80 }).includes('id=fx-1;'));
});

test('light theme changes inline colors but not the structure', () => {
  const source = 'run `code` and [docs](https://example.com)';
  const dark = render(source);
  const light = render(source, 80, { light: true });
  assert.notEqual(dark, light);
  assert.equal(stripAnsi(dark).replace(/\x1b\].*?\x1b\\/g, ''), stripAnsi(light).replace(/\x1b\].*?\x1b\\/g, ''));
});

const STREAM_DOCUMENT = [
  '# Title\n\nSome **bold** text with `code` and a [link](https://example.com/a).\n\n',
  '- first item\n- second item\n  continued\n\n1. one\n2. two\n\n> quoted line\n> more\n\n',
  'Setext heading\n---\n\n---\n\n',
  '| name | count |\n|------|------:|\n| api | 7 |\n| web | 12 |\n\n',
  '```zig\nconst value = "ready"; // note\n```\n\n',
  '    indented code\n\n',
  'Footnote ref[^1] and a trailing paragraph that is long enough to wrap around a narrow terminal width.\n\n',
  '[^1]: The note body.\n',
].join('');

const streamed = (source, size, cols = 40) => {
  md.resetLinkIds(1);
  const chunks = [];
  const stream = md.createMarkdownStream({ cols, write: (chunk) => chunks.push(chunk) });
  for (let index = 0; index < source.length; index += size) stream.push(source.slice(index, index + size));
  stream.end();
  return chunks.join('');
};

test('stream: any chunking produces the same bytes as one render', () => {
  for (const cols of [20, 40, 80]) {
    const whole = render(STREAM_DOCUMENT, cols);
    for (const size of [1, 2, 3, 5, 7, 16, 64, 1000]) assert.equal(streamed(STREAM_DOCUMENT, size, cols), whole, `${cols}/${size}`);
  }
});

test('stream: an incomplete line and a setext candidate line are held', () => {
  const chunks = [];
  const stream = md.createMarkdownStream({ cols: 40, write: (chunk) => chunks.push(chunk) });
  stream.push('hello wor');
  stream.push('ld\n');
  assert.equal(chunks.join(''), '');
  stream.push('\n');
  assert.equal(chunks.join(''), '  hello world');
  stream.push('next');
  assert.equal(chunks.join(''), '  hello world');
  stream.end();
  assert.equal(chunks.join(''), '  hello world\n\n  next');
});

test('stream: trailing newlines are held until more content arrives', () => {
  const chunks = [];
  const stream = md.createMarkdownStream({ cols: 40, write: (chunk) => chunks.push(chunk) });
  stream.push('one\n\n\n');
  assert.equal(chunks.join(''), '  one');
  stream.push('two\n');
  stream.end();
  assert.equal(chunks.join(''), '  one\n\n\n  two');
  assert.equal(chunks.join(''), render('one\n\n\ntwo\n', 40));
});

test('stream: tables and code blocks are written only once complete', () => {
  const chunks = [];
  const stream = md.createMarkdownStream({ cols: 40, write: (chunk) => chunks.push(chunk) });
  stream.push('| a | b |\n|---|---|\n| 1 | 2 |\n');
  assert.equal(chunks.join(''), '');
  stream.push('\nafter\n');
  assert.ok(chunks.join('').startsWith('  ┌'));
  stream.end();
  const codeChunks = [];
  const codeStream = md.createMarkdownStream({ cols: 40, write: (chunk) => codeChunks.push(chunk) });
  codeStream.push('```zig\nconst a = 1;\n');
  assert.equal(codeChunks.join(''), '');
  codeStream.push('```\n');
  codeStream.end();
  assert.ok(codeChunks.join('').includes('\x1b[2m─ zig'));
});

test('stream: output written so far never changes later', () => {
  const chunks = [];
  const stream = md.createMarkdownStream({ cols: 30, write: (chunk) => chunks.push(chunk) });
  const seen = [];
  for (const char of STREAM_DOCUMENT) {
    stream.push(char);
    seen.push(chunks.join(''));
  }
  stream.end();
  const final = chunks.join('');
  for (const prefix of seen) assert.ok(final.startsWith(prefix));
});

test('stream: leading whitespace before the first visible text is skipped', () => {
  assert.equal(streamed('  \n\n  hello\n', 3), '  hello');
  assert.equal(streamed('\n\n\nhello', 2), '  hello');
});

test('stream: setCols applies to text written afterwards', () => {
  md.resetLinkIds(1);
  const chunks = [];
  const stream = md.createMarkdownStream({ cols: 80, write: (chunk) => chunks.push(chunk) });
  stream.push('aaa bbb ccc\n\n');
  stream.setCols(8);
  stream.push('aaa bbb ccc\n\n');
  stream.end();
  assert.equal(chunks.join(''), '  aaa bbb ccc\n\n  aaa\n  bbb\n  ccc');
});

test('stream: empty and non-string pushes are ignored', () => {
  const chunks = [];
  const stream = md.createMarkdownStream({ cols: 40, write: (chunk) => chunks.push(chunk) });
  stream.push('');
  stream.push(undefined);
  stream.push(null);
  stream.end();
  assert.deepEqual(chunks, []);
});

test('render: zero columns render nothing and one column keeps no gutter', () => {
  assert.equal(render('hello', 0), '');
  assert.equal(render('ab', 1), 'a\nb');
});

test('the module is browser safe', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../web/fx-markdown.js', import.meta.url), 'utf8');
  assert.ok(!/from\s+['"]node:/.test(source));
  assert.ok(!/\brequire\(/.test(source));
  assert.ok(!/\bimport\s*\(/.test(source));
});
