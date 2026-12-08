// What `respond` and `review save` share to answer a code review.
import * as fs from 'node:fs'
import { sha256, snapshotDirectory } from './metadata.ts'
import type {
    CodeResponseFile,
    CodeReviewFile,
    ResponseContent,
    ResponseMetadata
} from './schema.ts'

/**
 * Whether the reviewed Code differs from what the review recorded, or
 * null when the review has no `codeSha256`. Throws when the Code cannot
 * be read.
 */
export function compareCode (
    codePath:string,
    reviewDir:string,
    codeSha256:string|null
):{ isDir:boolean, codeChanged:boolean|null } {
    const isDir = fs.statSync(codePath).isDirectory()
    const hash = isDir ?
        snapshotDirectory(codePath, reviewDir).sha256 :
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
