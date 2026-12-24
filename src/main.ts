/* External */
import { dirname, resolve } from '@std/path'
import * as colors from '@std/fmt/colors'
/* Exported API */
import { readFileTree } from './api/files/deno/mod.ts'
import { readGitTree } from './api/files/git/mod.ts'
import { FileIgnoreRules } from './api/filetree/mod.ts'
import { validate } from './api/validate/mod.ts'
import { consoleFormat, resultToJSONStr } from './api/output/mod.ts'
/* Purely internal */
import { setupLogging } from './utils/logger.ts'
import { parseOptions } from './setup/options.ts'
/* Types */
import type { Config, ValidationResult } from './api/validate/mod.ts'

/** Write the validation output to `path`, creating its parent directories if they do not exist. */
export function writeOutput(path: string, output: string): void {
  try {
    Deno.writeTextFileSync(path, output)
  } catch (error) {
    if (!(error instanceof Deno.errors.NotFound)) throw error
    // Only create directories if needed, because write permission may be limited to the output file
    Deno.mkdirSync(dirname(path), { recursive: true })
    Deno.writeTextFileSync(path, output)
  }
}

/**
 * Validation entrypoint intended for command line usage with Deno
 *
 * Parses command line options, runs validation, and formats the result. Call `validate` directly for other environments
 */
export async function main(): Promise<ValidationResult> {
  const options = await parseOptions(Deno.args)
  colors.setColorEnabled(options.color ?? false)
  setupLogging(options.debug)

  const absolutePath = resolve(options.datasetPath)
  const prune = new FileIgnoreRules([], 'prune')
  if (options.prune) {
    // Opaque BIDS directories are ignored by default but still included to allow lookups,
    // including size estimates and symlink resolution in git trees.
    // Pruning is an extreme measure to reduce memory usage and IO ops and may have unintended consequences.
    prune.addDefaults('ignore')
  }
  const tree = options.gitRef
    ? await readGitTree(absolutePath, options.gitRef, prune, options.preferredRemote)
    : await readFileTree(absolutePath, prune, options.preferredRemote)

  const config = options.config ? JSON.parse(Deno.readTextFileSync(options.config)) as Config : {}

  // Run the schema based validator
  const schemaResult = await validate(tree, options, config)

  // Handle backward compatibility: if --json is used, override format
  const outputFormat = options.json ? 'json' : (options.format || 'text')

  let output_string = ''
  if (outputFormat === 'json') {
    output_string = resultToJSONStr(schemaResult, false)
  } else if (outputFormat === 'json_pp') {
    output_string = resultToJSONStr(schemaResult, true)
  } else {
    output_string = consoleFormat(schemaResult, {
      verbose: options.verbose ? options.verbose : false,
    })
  }

  if (options.outfile) {
    if (globalThis.Deno) {
      writeOutput(options.outfile, output_string)
    } else {
      console.error('Output to file only supported in Deno runtime')
      console.log(output_string)
    }
  } else {
    console.log(output_string)
  }

  return schemaResult
}
