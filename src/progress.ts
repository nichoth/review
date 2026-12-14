import { constants } from 'node:os'

// The Progress Display: a live status drawn on stderr. Per ADR-006 it is
// written here; redeye's status display was only a reference.

export interface RunReporter {
    // An attempt is starting: attempt n of max.
    attempt(n:number, max:number):void;
    // The attempt's answer failed validation; a retry follows.
    invalid(problems:number):void;
    // One formatted activity line from the harness.
    line(text:string):void;
    // The run ended.
    finish(ok:boolean):void;
}

export interface ProgressDisplay {
    // The Run Reporter for one harness run, which gets its own status row.
    // `label` tells the rows apart when runs overlap.
    reporter(label?:string):RunReporter;
    // Stop drawing, leave the heading with its final status and time, and
    // show the cursor. Call before writing anything else.
    finish(ok:boolean):void;
}

export interface Heading {
    // What the command is doing, such as `Reviewing`.
    action:string;
    // The file it is doing it to.
    name:string;
    harness:string;
    model:string;
    effort:string|null;
}

interface Row {
    label?:string;
    attempt:number;
    max:number;
    status:'running'|'retrying'|'done'|'failed';
}

const ESC = '\x1b['
const HIDE_CURSOR = `${ESC}?25l`
const SHOW_CURSOR = `${ESC}?25h`
const DEFAULT_COLUMNS = 80
const DEFAULT_ROWS = 24
const TICK_MS = 1000
// The most lines of harness activity on screen.
const LOG_CAP = 10
const SIGNALS = ['SIGINT', 'SIGTERM'] as const

const silent:ProgressDisplay = {
    reporter: () => ({
        attempt () {},
        invalid () {},
        line () {},
        finish () {}
    }),
    finish () {}
}

// CJK and emoji take two columns. Counting every character from here up as
// two only ever cuts a line early.
function charColumns (char:string):number {
    return char.codePointAt(0)! < 0x1100 ? 1 : 2
}

function columnsOf (text:string):number {
    return [...text].reduce((sum, char) => sum + charColumns(char), 0)
}

// Cut to `width` columns so a line never wraps, which would throw off the
// count of rows to erase. Control characters would do the same.
function fit (text:string, width:number):string {
    let fitted = ''
    let used = 0
    for (const char of text) {
        used += charColumns(char)
        if (used > width) break
        fitted += /\p{Cc}/u.test(char) ? ' ' : char
    }
    return fitted
}

function elapsed (ms:number):string {
    const seconds = Math.floor(ms / 1000)
    return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

function statusText ({ label, attempt, max, status }:Row):string {
    const count = `attempt ${attempt}/${max}`
    // A lone run that is running needs no word for it.
    if (status === 'running') return label ? `running, ${count}` : count
    if (status === 'retrying') return `${count}: answer invalid, retrying`
    return `${status}, ${count}`
}

function rowText (row:Row):string {
    const text = statusText(row)
    return row.label ? `${row.label}: ${text}` : text
}

function terminalDisplay (
    heading:Heading,
    stream:NodeJS.WriteStream
):ProgressDisplay {
    const started = Date.now()
    const rows:Row[] = []
    // The newest lines of harness activity.
    const log:string[] = []
    const effort = heading.effort ? `, ${heading.effort}` : ''
    const task = `${heading.action} ${heading.name}`
    const settings = `${heading.harness} ${heading.model}${effort}`
    // The width of each line on screen from the last paint.
    let drawn:number[] = []
    let outcome:'done'|'failed'|undefined

    const render = () => {
        const width = stream.columns || DEFAULT_COLUMNS
        const time = (outcome ? ` -- ${outcome}` : '') +
            ` -- ${elapsed(Date.now() - started)}`
        const whole = `${task} -- ${settings}${time}`
        // A heading too long for one line puts the run settings on their
        // own, so a long name cannot cut them off.
        const head = fit(whole, width).length === whole.length ?
            [whole] :
            // The name gives way, so the time always shows.
            [fit(task, width - time.length) + time, settings]
        const lines = [
            ...head.map(text => fit(text, width)),
            ...rows.map(row => fit(rowText(row), width))
        ]
        // The log gets the rows left under the heading, less one for the
        // separator and one for the cursor.
        const room = Math.min(LOG_CAP,
            (stream.rows || DEFAULT_ROWS) - lines.length - 2)
        if (!outcome && log.length && room > 0) {
            lines.push('-'.repeat(Math.min(width, 50)),
                ...log.slice(-room).map(text => fit(text, width)))
        }
        // A terminal narrowed since the last paint has wrapped its lines.
        const up = drawn.reduce(
            (sum, used) => sum + Math.max(1, Math.ceil(used / width)), 0)
        // Back to the first drawn line, and clear from there down.
        const erase = up ? `${ESC}${up}A\r${ESC}0J` : ''
        stream.write(erase + lines.map(line => `${line}\n`).join(''))
        drawn = lines.map(columnsOf)
    }

    const showCursor = () => { stream.write(SHOW_CURSOR) }
    stream.write(HIDE_CURSOR)
    stream.on('resize', render)
    const timer = setInterval(render, TICK_MS).unref()
    // For a crash: nothing else would give the cursor back.
    process.on('exit', showCursor)

    const finish = (ok:boolean) => {
        if (outcome) return
        outcome = ok ? 'done' : 'failed'
        clearInterval(timer)
        stream.off('resize', render)
        process.off('exit', showCursor)
        for (const signal of SIGNALS) process.off(signal, interrupt)
        // An interrupted run never reports, so it must not read as going.
        for (const row of rows) {
            if (row.status !== 'done') row.status = 'failed'
        }
        render()
        showCursor()
    }
    // The harness is in the same process group, and gets Ctrl-C itself.
    const interrupt = (signal:NodeJS.Signals) => {
        finish(false)
        process.exit(128 + constants.signals[signal])
    }
    for (const signal of SIGNALS) process.on(signal, interrupt)

    return {
        finish,
        reporter (label) {
            const row:Row = { label, attempt: 0, max: 0, status: 'running' }
            rows.push(row)
            return {
                attempt (n, max) {
                    row.attempt = n
                    row.max = max
                    render()
                },
                invalid () {
                    row.status = 'retrying'
                    render()
                },
                line (text) {
                    log.push(label ? `${label}: ${text}` : text)
                    if (log.length > LOG_CAP) log.shift()
                    render()
                },
                finish (ok) {
                    row.status = ok ? 'done' : 'failed'
                    render()
                }
            }
        }
    }
}

// Draws only on a terminal, so piped and CI output is unchanged.
export function createProgress (heading:Heading):ProgressDisplay {
    return process.stderr.isTTY ?
        terminalDisplay(heading, process.stderr) :
        silent
}
