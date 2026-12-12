import { assert, assertEquals, assertStringIncludes } from '@std/assert'
import { join } from '@std/path'
import { validatePath } from './common.ts'

const dataPath = 'sub-01/ieeg/sub-01_task-rest_acq-a_ieeg.edf'
const missingSidecarMessage = 'No applicable JSON sidecar was found. '
const cases = [
  { name: 'no sidecar', files: {}, missingSidecar: true },
  {
    name: 'only an unrelated sidecar',
    files: { 'task-other_ieeg.json': '{}' },
    missingSidecar: true,
  },
  { name: 'empty matching sidecar', files: { 'ieeg.json': '{}' } },
  { name: 'malformed matching sidecar', files: { 'ieeg.json': '{' }, other: 'JSON_INVALID' },
  {
    name: 'ambiguous matching sidecars',
    files: { 'task-rest_ieeg.json': '{}', 'acq-a_ieeg.json': '{}' },
    other: 'MULTIPLE_INHERITABLE_FILES',
  },
  {
    name: 'inherited sidecar supplies the required key',
    files: { 'ieeg.json': '{"PowerLineFrequency":60}' },
    hasKey: true,
  },
]

Deno.test('missing required sidecar field explains whether an applicable JSON exists', async (t) => {
  for (const { name, files, missingSidecar, hasKey, other } of cases) {
    await t.step(name, async (t) => {
      const root = await Deno.makeTempDir()
      try {
        await Deno.mkdir(join(root, 'sub-01', 'ieeg'), { recursive: true })
        await Deno.writeTextFile(
          join(root, 'dataset_description.json'),
          '{"Name":"Synthetic sidecar test","BIDSVersion":"1.11.1"}',
        )
        await Deno.writeTextFile(join(root, dataPath), '')
        for (const [path, contents] of Object.entries(files)) {
          await Deno.writeTextFile(join(root, path), contents)
        }

        const { result } = await validatePath(t, root)
        const issues = result.issues.get({
          code: 'SIDECAR_KEY_REQUIRED',
          subCode: 'PowerLineFrequency',
        })
        if (other) assert(result.issues.get({ code: other }).length > 0)
        assertEquals(issues.length, hasKey ? 0 : 1)
        if (hasKey) return

        const issue = issues[0]
        assertEquals(issue.location, `/${dataPath}`)
        assertEquals(issue.severity, 'error')
        assertStringIncludes(issue.issueMessage ?? '', 'Field description: ')
        assertEquals(
          issue.issueMessage?.startsWith(missingSidecarMessage),
          Boolean(missingSidecar),
        )
      } finally {
        await Deno.remove(root, { recursive: true })
      }
    })
  }
})
