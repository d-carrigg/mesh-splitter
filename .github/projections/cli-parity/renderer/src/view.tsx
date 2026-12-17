import {tableSortControls, type Entity} from '@githubnext/projections-sdk/kit'
import {ContentView, DataTable, EmptyDomain, useTableProps} from '@githubnext/projections-sdk/kit/react'
import type {DataTableColumn, RendererProps, ViewOptions} from '@githubnext/projections-sdk/kit/react'

// One row per feature: where it is in the app, the command line option that does the same, and who has it.
const text = (key: string) => (entity: Entity) => {
  const value = entity.data?.[key]
  return typeof value === 'string' ? value : undefined
}

const columns: DataTableColumn<Entity>[] = [
  {id: 'feature', label: 'Feature', value: entity => entity.label},
  {id: 'app', label: 'In the app', value: text('app')},
  {id: 'cli', label: 'Command line', value: text('cli'), font: 'code'},
  {id: 'status', label: 'Who has it', value: text('status')},
]

// The rows' order: the groups as the app lays them out, with what the catalog doesn't name first.
const groups = [
  'Not in the catalog yet',
  'Open and save',
  'Split',
  'Edit parts',
  'Move and reshape',
  'Cut, plates and connectors',
  'Export',
  'Check and name',
]
const groupOf = (row: {before?: Entity | null; after?: Entity | null}) => {
  const entity = row.after ?? row.before
  return (entity && text('group')(entity)) ?? ''
}

export const options: ViewOptions = {
  controls: tableSortControls({columns}),
  nouns: {feature: {singular: 'feature', plural: 'features'}},
  facts: ({model}) => {
    const ids = model.entities.filter(row => row.after?.data?.status === 'App only').map(row => row.id)
    return ids.length ? [{type: 'fact', id: 'app-only', count: ids.length, noun: {singular: 'only in the app', plural: 'only in the app'}, ids}] : []
  },
}

export function View(props: RendererProps) {
  const table = useTableProps(props)
  const rows = [...props.model.entities].sort((a, b) => groups.indexOf(groupOf(a)) - groups.indexOf(groupOf(b)))
  if (!rows.length) return <EmptyDomain>No app features here.</EmptyDomain>
  return (
    <ContentView>
      <DataTable
        {...table}
        label="Features"
        noun="features"
        columns={columns}
        rows={rows}
        group={row => ({key: groupOf(row), label: groupOf(row)})}
        tone={entity => (entity.data?.status === 'App only' ? 'flag' : 'quiet')}
      />
    </ContentView>
  )
}
