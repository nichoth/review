// What `respond` and `review save` share to answer a review.
import * as fs from 'node:fs'
import { sha256, snapshotDirectory } from './metadata.ts'
import { digestSkips } from './review-folder.ts'
import type {
    CodeResponseFile,
    CodeReviewFile,
    ResponseContent,
    ResponseMetadata,
    SpecResponseFile,
    SpecReviewFile
} from './schema.ts'

/**
 * Whether the reviewed Code differs from what the review recorded, or
 * null when the review has no `codeSha256`. Throws when the Code cannot
 * be read.
 * The review left out the Review Root of the cwd and its own folder,
 * and so does this.
 */
export function compareCode (
    codePath:string,
    reviewDir:string,
    codeSha256:string|null
):{ isDir:boolean, codeChanged:boolean|null } {
    const isDir = fs.statSync(codePath).isDirectory()
    const hash = isDir ?
        snapshotDirectory(codePath, digestSkips(reviewDir)).sha256 :
        sha256(fs.readFileSync(codePath))
    const codeChanged = codeSha256 === null ? null : hash !== codeSha256
    return { isDir, codeChanged }
}

/**
 * The Response File of a code review. `specChanged` is only given when
 * the review had a Spec.
 */
export function codeResponse (
    review:CodeReviewFile,
    meta:ResponseMetadata,
    changed:{ codeChanged:boolean|null, specChanged:boolean|undefined },
    { responses }:ResponseContent
):CodeResponseFile {
    const { codeChanged, specChanged } = changed
    const hadSpec = specChanged !== undefined
    return {
        code: review.code,
        ...(hadSpec && { spec: review.spec }),
        ...meta,
        codeChanged,
        ...(hadSpec && { specChanged }),
        responses
    }
}

/**
 * The Response File of a spec review.
 */
export function specResponse (
    review:SpecReviewFile,
    meta:ResponseMetadata,
    specChanged:boolean,
    { responses }:ResponseContent
):SpecResponseFile {
    return { spec: review.spec, ...meta, specChanged, responses }
}
