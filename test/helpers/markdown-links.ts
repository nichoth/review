/**
 * The targets of the markdown links `[text](target)` in a document.
 */
export function links (text:string):string[] {
    return [...text.matchAll(/\]\(([^)\s]+)\)/g)].map(m => m[1]!)
}
