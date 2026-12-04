import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const migrationPlan = readFileSync(new URL('../../../docs/expenses/SMART_EXPENSE_SUPPLIER_QA_MIGRATION_PLAN.md', import.meta.url), 'utf8')

const expectedArtifacts = [
  {
    filename: '20261201112459_smart_expense_capture_audit_and_document_types.sql',
    sha256: 'EC0B78BC966F972C8E96E8077B5A5569E946E046758183642BD1AD465D9FEE03',
  },
  {
    filename: '20261201113521_smart_expense_ai_usage_caps.sql',
    sha256: '3EBE27BA8642F5F55860897AF959FD9C8680312D9AF94CAAE9E2779837073B3D',
  },
  {
    filename: '20261201114518_smart_expense_supplier_master.sql',
    sha256: '5ADC855E1E6C0D3ABD95B169F292B8459916370F45CE48278DF0C7650DE86F83',
  },
  {
    filename: '20261201115106_smart_expense_capture_supplier_confirmation.sql',
    sha256: '07CD0AEEC715BEF85D398A9DF5312B9EA9DCF40C1CE1B2F800E9A06FF3D87B47',
  },
  {
    filename: '20261201122316_link_existing_expense_supplier.sql',
    sha256: 'BC0A537C83E579A4DB5F8A61AC18121C5670162CFFD281E545EEF287CEFDBEB7',
  },
]

describe('smart expense supplier QA migration plan', () => {
  it('documents the exact artifacts in application order', () => {
    const documentedArtifacts = [...migrationPlan.matchAll(/^\| (\d+) \| `([^`]+)` \| `([A-F0-9]{64})` \|/gm)]
      .map(([, order, filename, sha256]) => ({ order: Number(order), filename: filename.slice('supabase/migrations/'.length), sha256 }))

    expect(documentedArtifacts).toEqual(expectedArtifacts.map((artifact, index) => ({
      order: index + 1,
      ...artifact,
    })))
  })

  it('keeps each documented SHA-256 bound to its local migration contents', () => {
    for (const artifact of expectedArtifacts) {
      const contents = readFileSync(new URL(`../../../supabase/migrations/${artifact.filename}`, import.meta.url))
      const actualSha256 = createHash('sha256').update(contents).digest('hex').toUpperCase()

      expect(actualSha256, artifact.filename).toBe(artifact.sha256)
    }
  })
})
