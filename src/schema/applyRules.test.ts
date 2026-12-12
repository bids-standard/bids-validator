// @ts-nocheck test file uses untyped schema stubs and dynamic rule structures
import { assert, assertEquals } from '@std/assert'
import { applyRules, evalCheck } from './applyRules.ts'
import { DatasetIssues } from '../issues/datasetIssues.ts'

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

const deprecatedFieldSchema = {
  objects: {
    metadata: {
      AcquisitionDuration: {
        name: 'AcquisitionDuration',
        description: 'Duration (in seconds) of scan acquisition.',
        type: 'number',
      },
      DelayTime: {
        name: 'DelayTime',
        description: 'Delay after the scanner trigger.',
        type: 'number',
      },
      RepetitionTime: {
        name: 'RepetitionTime',
        description: 'The time in seconds between the beginning of two successive volumes.',
        type: 'number',
      },
      TaskName: {
        name: 'TaskName',
        description: 'Name of the task.',
        type: 'string',
      },
      ProhibitedField: {
        name: 'ProhibitedField',
        description: 'A field that is prohibited for this rule.',
        type: 'string',
      },
    },
  },
  rules: {
    sidecars: {
      func: {
        MRIFuncTimingParameters: {
          selectors: ['suffix == "bold"'],
          fields: {
            AcquisitionDuration: { level: 'deprecated' },
            DelayTime: 'optional',
            RepetitionTime: 'recommended',
            TaskName: 'required',
            ProhibitedField: 'prohibited',
          },
        },
      },
    },
    json: {
      DeprecatedJsonKey: {
        selectors: ['true'],
        fields: {
          AcquisitionDuration: { level: 'deprecated' },
        },
      },
    },
  },
}

function deprecatedTestContext(
  { sidecar = {}, json = {} }: {
    sidecar?: Record<string, unknown>
    json?: Record<string, unknown>
  } = {},
) {
  return {
    path: '/sub-01/func/sub-01_task-rest_bold.nii',
    extension: '.nii',
    suffix: 'bold',
    sidecar,
    json,
    sidecarKeyOrigin: Object.fromEntries(
      Object.keys(sidecar).map((key) => [key, '/sub-01/func/sub-01_task-rest_bold.json']),
    ),
    dataset: {
      issues: new DatasetIssues(),
      dataset_description: { DatasetType: 'raw' },
      sidecarKeyValidated: new Set<string>(),
    },
  }
}

Deno.test('present deprecated sidecar field warns', () => {
  const context = deprecatedTestContext({ sidecar: { AcquisitionDuration: 10 } })
  applyRules(deprecatedFieldSchema, context)
  const deprecated = context.dataset.issues.get({ code: 'SIDECAR_KEY_DEPRECATED' })
  assertEquals(deprecated.length, 1)
  assertEquals(deprecated[0].subCode, 'AcquisitionDuration')
  assertEquals(deprecated[0].severity, 'warning')
  assertEquals(deprecated[0].rule, 'rules.sidecars.func.MRIFuncTimingParameters')
  assertEquals(context.dataset.issues.get({ code: 'JSON_KEY_DEPRECATED' }).length, 0)
})

Deno.test('present deprecated JSON field warns', () => {
  const context = deprecatedTestContext({ json: { AcquisitionDuration: 10 } })
  context.path = '/dataset_description.json'
  context.extension = '.json'
  applyRules(deprecatedFieldSchema, context)
  const deprecated = context.dataset.issues.get({ code: 'JSON_KEY_DEPRECATED' })
  assertEquals(deprecated.length, 1)
  assertEquals(deprecated[0].subCode, 'AcquisitionDuration')
  assertEquals(deprecated[0].severity, 'warning')
  assertEquals(context.dataset.issues.get({ code: 'SIDECAR_KEY_DEPRECATED' }).length, 0)
})

Deno.test('missing deprecated sidecar field does not warn', () => {
  const context = deprecatedTestContext()
  applyRules(deprecatedFieldSchema, context)
  assertEquals(context.dataset.issues.get({ code: 'SIDECAR_KEY_DEPRECATED' }).length, 0)
  assertEquals(context.dataset.issues.get({ code: 'JSON_KEY_DEPRECATED' }).length, 0)
})

Deno.test('present non-deprecated fields keep their existing behavior', () => {
  const context = deprecatedTestContext({
    sidecar: { DelayTime: 1, RepetitionTime: 2, TaskName: 'rest', ProhibitedField: 'x' },
  })
  applyRules(deprecatedFieldSchema, context)
  assertEquals(context.dataset.issues.get({ code: 'SIDECAR_KEY_DEPRECATED' }).length, 0)
  assertEquals(context.dataset.issues.get({ code: 'SIDECAR_KEY_RECOMMENDED' }).length, 0)
  assertEquals(context.dataset.issues.get({ code: 'SIDECAR_KEY_REQUIRED' }).length, 0)
  assertEquals(context.dataset.issues.get({ code: 'JSON_SCHEMA_VALIDATION_ERROR' }).length, 0)
})
