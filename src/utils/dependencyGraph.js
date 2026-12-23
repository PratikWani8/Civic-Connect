export const DEPENDENCY_TYPES = Object.freeze({
  DEPENDS_ON: 'depends_on',
  BLOCKS: 'blocks',
  RELATED_TO: 'related_to',
})

export const RESOLVED_STATUSES = new Set(['Resolved', 'Completed', 'Closed'])

export function isBlockingEdge(edge) {
  return edge?.type === DEPENDENCY_TYPES.DEPENDS_ON || edge?.type === DEPENDENCY_TYPES.BLOCKS
}

export function normalizeBlockingDirection(edge) {
  if (!edge || !edge.sourceId || !edge.targetId) return null
  if (edge.type === DEPENDENCY_TYPES.DEPENDS_ON) {
    return { prerequisiteId: edge.targetId, dependentId: edge.sourceId }
  }
  if (edge.type === DEPENDENCY_TYPES.BLOCKS) {
    return { prerequisiteId: edge.sourceId, dependentId: edge.targetId }
  }
  return null
}

export function buildBlockingAdjacency(edges = []) {
  const prereqToDependents = new Map()
  const dependentToPrereqs = new Map()

  for (const edge of edges) {
    const dir = normalizeBlockingDirection(edge)
    if (!dir) continue
    if (!prereqToDependents.has(dir.prerequisiteId)) {
      prereqToDependents.set(dir.prerequisiteId, new Set())
    }
    prereqToDependents.get(dir.prerequisiteId).add(dir.dependentId)

    if (!dependentToPrereqs.has(dir.dependentId)) {
      dependentToPrereqs.set(dir.dependentId, new Set())
    }
    dependentToPrereqs.get(dir.dependentId).add(dir.prerequisiteId)
  }

  return { prereqToDependents, dependentToPrereqs }
}

export function canReach(adjacency, startId, targetId) {
  if (startId === targetId) return true
  const visited = new Set([startId])
  const queue = [startId]

  while (queue.length > 0) {
    const current = queue.shift()
    const neighbors = adjacency.get(current)
    if (!neighbors) continue
    for (const next of neighbors) {
      if (next === targetId) return true
      if (!visited.has(next)) {
        visited.add(next)
        queue.push(next)
      }
    }
  }
  return false
}

export function validateNewDependency(existingEdges = [], candidate) {
  const { sourceId, targetId, type } = candidate || {}
  if (!sourceId || !targetId) {
    return { valid: false, code: 'INVALID_NODES', error: 'Both source and target IDs are required.' }
  }
  if (sourceId === targetId) {
    return { valid: false, code: 'SELF_DEPENDENCY', error: 'An item cannot depend on or block itself.' }
  }
  if (!Object.values(DEPENDENCY_TYPES).includes(type)) {
    return { valid: false, code: 'INVALID_TYPE', error: 'Unsupported dependency type.' }
  }

  const duplicate = existingEdges.some(
    (e) => e.sourceId === sourceId && e.targetId === targetId && e.type === type
  )
  if (duplicate) {
    return { valid: false, code: 'DUPLICATE_DEPENDENCY', error: 'This dependency already exists.' }
  }

  if (type === DEPENDENCY_TYPES.RELATED_TO) {
    return { valid: true }
  }

  const dir = normalizeBlockingDirection(candidate)
  const { prereqToDependents } = buildBlockingAdjacency(existingEdges)
  if (canReach(prereqToDependents, dir.dependentId, dir.prerequisiteId)) {
    return {
      valid: false,
      code: 'CYCLE_DETECTED',
      error: 'Adding this dependency would create a circular blocking dependency.',
    }
  }

  return { valid: true }
}

export function evaluateDependencyState(nodeId, existingEdges = [], statusById = {}) {
  const { dependentToPrereqs, prereqToDependents } = buildBlockingAdjacency(existingEdges)
  const prereqs = [...(dependentToPrereqs.get(nodeId) || [])]
  const dependents = [...(prereqToDependents.get(nodeId) || [])]
  const unresolvedPrereqs = prereqs.filter((id) => !RESOLVED_STATUSES.has(statusById[id]))

  return {
    nodeId,
    isBlocked: unresolvedPrereqs.length > 0,
    actionable: unresolvedPrereqs.length === 0,
    prerequisiteIds: prereqs,
    unresolvedPrerequisiteIds: unresolvedPrereqs,
    dependentIds: dependents,
  }
}

export function topologicalOrder(nodeIds = [], edges = []) {
  const { prereqToDependents, dependentToPrereqs } = buildBlockingAdjacency(edges)
  const inDegree = new Map()
  for (const id of nodeIds) {
    inDegree.set(id, 0)
  }
  for (const [dep, prereqs] of dependentToPrereqs.entries()) {
    if (!inDegree.has(dep)) continue
    let count = 0
    for (const p of prereqs) {
      if (inDegree.has(p)) count++
    }
    inDegree.set(dep, count)
  }

  const queue = [...inDegree.entries()].filter(([, d]) => d === 0).map(([id]) => id)
  const ordered = []

  while (queue.length > 0) {
    const current = queue.shift()
    ordered.push(current)
    for (const next of prereqToDependents.get(current) || []) {
      if (!inDegree.has(next)) continue
      const deg = inDegree.get(next) - 1
      inDegree.set(next, deg)
      if (deg === 0) queue.push(next)
    }
  }

  return {
    order: ordered,
    hasCycle: ordered.length !== inDegree.size,
  }
}
