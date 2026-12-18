import {tableSortControls, type Entity} from '@githubnext/projections-sdk/kit'
import {ContentView, DataTable, EmptyDomain, useTableProps} from '@githubnext/projections-sdk/kit/react'
import type {DataTableColumn, RendererProps, ViewOptions} from '@githubnext/projections-sdk/kit/react'

// One table for cli-parity, docs-coverage and examples: a row per feature (or example model), grouped, with a
// column for each data key the rows carry. A row is flagged when its feature is only in the app or its extractor
// set `flag` (no docs page, no screenshot, a model missing from a place).
const text = (key: string) => (entity: Entity) => {
  const value = entity.data?.[key]
  return typeof value === 'string' ? value : undefined
}

// Every column a projection may fill, in order; a column no row fills is left out.
const known: [string, string, 'code'?][] = [
  ['app', 'In the app'],
  ['cli', 'Command line', 'code'],
  ['page', 'Docs page'],
  ['image', 'Screenshot'],
  ['web', 'Web app'],
  ['plugin', 'OrcaSlicer plugin'],
  ['docs', 'docs/examples.md'],
  ['readme', 'examples/README.md'],
  ['kit', 'Publish kit'],
  ['maker', 'Made by', 'code'],
  ['status', 'Status'],
]

// The rows' order: what the catalog doesn't name first, then the groups as the app lays them out.
const groups = [
  'Not in the catalog yet',
  'Open and save',
  'Split',
  'Edit parts',
  'Move and reshape',
  'Cut, plates and connectors',
  'Export and send',
  'Export',
  'Check and name',
  'Keyboard shortcuts',
]
const entityOf = (row: {before?: Entity | null; after?: Entity | null}) => row.after ?? row.before
const groupOf = (row: {before?: Entity | null; after?: Entity | null}) => {
  const entity = entityOf(row)
  return (entity && text('group')(entity)) ?? ''
}
const rank = (group: string) => (groups.includes(group) ? groups.indexOf(group) : groups.length)
const flagged = (entity: Entity | null | undefined) => !!entity && (entity.data?.status === 'App only' || entity.data?.flag === true)

export const options: ViewOptions = {
  controls: tableSortControls({columns: known.map(([id, label]) => ({id, label, value: text(id)}))}),
  nouns: {feature: {singular: 'feature', plural: 'features'}, model: {singular: 'model', plural: 'models'}},
  facts: ({model}) => {
    const ids = model.entities.filter(row => flagged(row.after)).map(row => row.id)
    return ids.length ? [{type: 'fact', id: 'flagged', count: ids.length, noun: {singular: 'flagged', plural: 'flagged'}, ids}] : []
  },
}

export function View(props: RendererProps) {
  const table = useTableProps(props)
  const rows = [...props.model.entities].sort((a, b) => rank(groupOf(a)) - rank(groupOf(b)))
  if (!rows.length) return <EmptyDomain>Nothing here.</EmptyDomain>
  const models = rows.some(row => entityOf(row)?.kind === 'model')
  const columns: DataTableColumn<Entity>[] = [
    {id: 'name', label: models ? 'Model' : 'Feature', value: entity => entity.label},
    ...known
      .filter(([id]) => rows.some(row => text(id)(row.after ?? row.before ?? ({} as Entity)) !== undefined))
      .map(([id, label, font]) => ({id, label, value: text(id), ...(font && {font})})),
  ]
  return (
    <ContentView>
      <DataTable
        {...table}
        label={models ? 'Example models' : 'Features'}
        noun={models ? 'models' : 'features'}
        columns={columns}
        rows={rows}
        group={row => ({key: groupOf(row), label: groupOf(row)})}
        tone={entity => (flagged(entity) ? 'flag' : 'quiet')}
      />
    </ContentView>
  )
}
