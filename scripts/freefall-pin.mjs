export const FREEFALL = {
  repo: 'https://github.com/walidboulanouar/freefall',
  version: '0.4.0',
  commit: '07f946267b24154658c5506bef07ae13e83a074e',
  downloads: {
    darwin: { file: 'Freefall-macOS.dmg', sha256: '6e0674909f2c698e92bc8d3563ace351c9b1e1f875da97dfa17dee6c0ec05586' },
    win32: { file: 'Freefall-windows-x64.msi', sha256: '39972f71f2ed870af9b9c4f12fdcd9abbec37e97490f968da7843c863069cb99' },
  },
};

const LINUX = 'clients/linux/src/lib.rs';
const RUNNER = 'clients/core/src/runner.rs';
const BRAIN = 'src/freefall/server/session.py';

export const EDITS = [
  {
    file: LINUX,
    find: 'pub const STOP_USAGE: &str = "freefall-linux stop     stop the running client on any desktop (or kill -USR1 <pid>)";\n',
    replace: `pub const STOP_USAGE: &str = "freefall-linux stop     stop the running client on any desktop (or kill -USR1 <pid>)";
pub const STAY_USAGE: &str = "       [--stay]  stay connected and answer the brain until stopped (takes no --text)";
`,
  },
  {
    file: LINUX,
    find: `    let a = match runner::parse_args(&args) {
        Ok(a) => a,
        Err(e) if e == runner::USAGE => {
            println!("{e}\\n{MAX_WIDTH_USAGE}\\n{STOP_USAGE}");`,
    replace: `    let stay = args.iter().any(|arg| arg == "--stay");
    let args: Vec<String> = args.into_iter().filter(|arg| arg != "--stay").collect();
    let mut a = match runner::parse_args(&args) {
        Ok(a) => a,
        Err(e) if e == runner::USAGE => {
            println!("{e}\\n{MAX_WIDTH_USAGE}\\n{STAY_USAGE}\\n{STOP_USAGE}");`,
  },
  {
    file: LINUX,
    find: '    let print = |line: String| println!("{line}");\n',
    replace: `    if stay {
        if a.text.is_some() {
            eprintln!("--stay answers the brain's requests, so it takes no --text");
            return 2;
        }
        a.text = Some(String::new());
    }
    let print = |line: String| println!("{line}");
`,
  },
  {
    file: RUNNER,
    find: 'const TASK_TIMEOUT: &str = "timed out before the task ended";\n',
    replace: 'const TASK_TIMEOUT: &str = "timed out before the task ended";\nconst STAY: Duration = Duration::MAX;\n',
  },
  {
    file: RUNNER,
    find: `    c.send_text(text)?;
    let start = Instant::now();
    let outcome = wait_for_task(&mut c, Duration::from_secs(a.seconds), || start.elapsed());`,
    replace: `    let budget = if text.is_empty() {
        output("staying connected; stop with Esc twice or \`freefall-linux stop\`".into());
        STAY
    } else {
        c.send_text(text)?;
        Duration::from_secs(a.seconds)
    };
    let start = Instant::now();
    let outcome = wait_for_task(&mut c, budget, || start.elapsed());`,
  },
  {
    file: RUNNER,
    find: `    let mut own = OwnTask::default();
    loop {
        let now = elapsed();\n`,
    replace: `    let mut own = OwnTask::default();
    let stay = budget == STAY;
    let mut logged = String::new();
    loop {
        if stay {
            for r in c.results.drain(..) {
                println!("{}", result_line(&r));
            }
            for s in c.said.drain(..) {
                println!("say: {s}");
            }
            for line in c.log.drain(..) {
                if line != logged {
                    println!("log: {line}");
                    logged = line;
                }
            }
        }
        let now = elapsed();\n`,
  },
  {
    file: RUNNER,
    find: 'Some(BrainEvent::TaskUpdated(t)) if own.is_own(&t) =>',
    replace: 'Some(BrainEvent::TaskUpdated(t)) if !stay && own.is_own(&t) =>',
  },
  {
    file: RUNNER,
    find: 'Some(BrainEvent::Error(e)) if REFUSED_REQUEST.contains(&e.code.as_str()) =>',
    replace: 'Some(BrainEvent::Error(e)) if !stay && REFUSED_REQUEST.contains(&e.code.as_str()) =>',
  },
  {
    file: BRAIN,
    find: `                f = self.ring.newest()
                return dict(
                    jpeg=f.b64(),
                    seq=f.seq,`,
    replace: `                f = self.ring.newest()
                table = await self.elements.wait_for(f.seq, f.width, f.height) if self.takes_tables else None
                return dict(
                    jpeg=f.b64(),
                    elements=table.lines() if table else [],
                    seq=f.seq,`,
  },
];
