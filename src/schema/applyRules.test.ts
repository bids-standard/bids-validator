// @ts-nocheck test file uses untyped schema stubs and dynamic rule structures
import { assert, assertEquals } from '@std/assert'
import { applyRules, evalCheck } from './applyRules.ts'
import { DatasetIssues } from '../issues/datasetIssues.ts'
import { BIDSContext, BIDSContextDataset } from './context.ts'
import { pathsToTree } from '../files/filetree.test.ts'
import { StringOpener } from '../files/openers.test.ts'

const ruleContextData = [
  {
    path: ['rules', 'checks', 'dwi', 'DWIVolumeCount'],
    context: {
      suffix: 'dwi',
      associations: {
        bvec: {
          n_cols: 4,
        },
        bval: {
          n_cols: 4,
        },
      },
      nifti_header: {
        dim: [0, 0, 0, 0, 4],
      },
    },
  },
]

const schemaDefs = {
  rules: {
    checks: {
      dwi: {
        DWIVolumeCount: {
          code: 'VOLUME_COUNT_MISMATCH',
          description:
            'The number of volumes in this scan does not match the number of volumes in the\ncorresponding .bvec a...',
          level: 'error',
          selectors: [
            'suffix == "dwi"',
            '"bval" in associations',
            '"bvec" in associations',
          ],
          checks: [
            'associations.bval.n_cols == nifti_header.dim[4]',
            'associations.bvec.n_cols == nifti_header.dim[4]',
          ],
        },
      },
    },
  },
}

Deno.test('evalCheck test', () => {
  ruleContextData.map((rcd) => {
    const rule = rcd.path.reduce((obj, key) => obj[key], schemaDefs)
    rule.selectors.map((selector: string) => {
      assert(evalCheck(selector, rcd.context), `${selector}, ${rcd.context}`)
    })
    rule.checks.map((check: string) => {
      assert(evalCheck(check, rcd.context), `${check}, ${rcd.context}`)
    })
  })
})

Deno.test('evalCheck ensure constructor access', () => {
  assert(
    evalCheck('foo.constructor.isArray(foo)', { foo: [1] }),
    'can not access Array prototype via constructor',
  )
})

Deno.test('evalCheck built in apis fail', () => {
  assert(evalCheck('fetch', {}) === undefined, 'fetch in evalCheck namespace')
})

Deno.test('evalCheck ensure expression language functions work', () => {
  const context = {
    x: [1, 2, 3, 4],
    y: [1, 1, 1, 1],
    dataset: { issues: new DatasetIssues() },
  }
  const rule = [
    {
      selectors: ['true'],
      checks: [
        'intersects(x, y)',
        'match("teststr", "est")',
        'type(x) == "array" && type(5) == "number"',
        'max(x) == 4',
        'min(x) == min(y)',
        'length(y) == count(y, 1)',
      ],
    },
  ]
  applyRules(rule, context)
  assertEquals(context.dataset.issues.get({ code: 'CHECK_ERROR' }).length, 0)
})
Deno.test(
  'evalCheck ensure expression language will fail appropriately',
  () => {
    const context = { dataset: { issues: new DatasetIssues() } }
    const rule = [
      {
        selectors: ['true'],
        checks: ['length(1)'],
      },
    ]
    applyRules(rule, context)
    assertEquals(context.dataset.issues.get({ code: 'CHECK_ERROR' }).length, 1)
  },
)

Deno.test('schema checks interpolate issue location, suggestion, and affected paths', () => {
  const context = {
    path: '/original.tsv',
    entities: { sub: '01' },
    dataset: { issues: new DatasetIssues() },
  }
  applyRules({
    check: {
      selectors: ['true'],
      checks: ['false'],
      issue: {
        code: 'DEMO_{entities.sub}',
        message: 'Check subject {entities.sub}',
        level: 'warning',
        location: '/sub-{entities.sub}/participants.tsv',
        suggestion: 'Review {path} for sub-{entities.sub}.',
        affects: ['/sub-{entities.sub}', '/participants.tsv', '/{unknown}'],
      },
    },
  }, context)

  const [issue] = context.dataset.issues.get({ code: 'DEMO_{entities.sub}' })
  assert(issue)
  assertEquals(issue.location, '/sub-01/participants.tsv')
  assertEquals(issue.suggestion, 'Review /original.tsv for sub-01.')
  assertEquals(issue.affects, ['/sub-01', '/participants.tsv', '/{unknown}'])
  assertEquals(issue.severity, 'warning')
  assertEquals(issue.rule, '.check')
  assertEquals(context.dataset.issues.codeMessages.get(issue.code), 'Check subject 01')
})

Deno.test('issue details can read standard context getters and array elements', async () => {
  const path = '/sub-01/sub-01_context.tsv'
  const tree = pathsToTree([path])
  const file = tree.get(path.slice(1))
  file.opener = new StringOpener('label\ntrial\n')
  const context = new BIDSContext(file, new BIDSContextDataset({ tree }))
  await context.loaded

  applyRules({
    check: {
      selectors: ['true'],
      checks: ['false'],
      issue: {
        code: 'DEMO',
        message: 'Check input',
        location: '{file.parent.path}',
        suggestion: 'Check {dataset.dataset_description.DatasetType}: {size} bytes.',
        affects: ['{columns.label[0]}', '{file.ignored}', '{unknown}'],
      },
    },
  }, context)

  const [issue] = context.dataset.issues.get({ code: 'DEMO' })
  assertEquals(issue.location, '/sub-01')
  assertEquals(issue.suggestion, `Check raw: ${file.size} bytes.`)
  assertEquals(issue.affects, ['trial', 'false', '{unknown}'])
})
