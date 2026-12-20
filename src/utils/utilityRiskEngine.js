import { CONFLICT_DISCLAIMER, DEFAULT_RISK_CONFIG } from '@/config/undergroundUtilities'

function parseDepth(value) {
  if (value === null || value === undefined || value === '') return null
  const num = Number(value)
  return Number.isFinite(num) && num >= 0 ? num : null
}

/**
 * Transparent, explainable risk classification engine for underground utility conflicts.
 * Missing depth information is NEVER treated as proof of safety.
 */
export function classifyConflictRisk({ utility, excavation, spatial, riskConfig = DEFAULT_RISK_CONFIG }) {
  const reasons = []
  const safetyBuffer = Number(riskConfig?.safetyBufferMeters ?? DEFAULT_RISK_CONFIG.safetyBufferMeters)
  const highProximity = Number(riskConfig?.highProximityMeters ?? DEFAULT_RISK_CONFIG.highProximityMeters)
  const depthMargin = Number(
    riskConfig?.depthClearanceMarginMeters ?? DEFAULT_RISK_CONFIG.depthClearanceMarginMeters
  )

  if (!spatial || !spatial.valid) {
    reasons.push(
      `Invalid or incomplete geometry prevents reliable spatial analysis (${spatial?.error || 'unknown error'}).`
    )
    return {
      riskLevel: 'needs_review',
      reasons,
      depthAnalysis: 'unavailable',
      disclaimer: CONFLICT_DISCLAIMER,
    }
  }

  const utilityDepth = parseDepth(utility?.estimatedDepthMeters)
  const excavationDepth = parseDepth(excavation?.plannedDepthMeters)
  const verificationStatus = utility?.verificationStatus || 'unverified'
  const isVerified = verificationStatus === 'verified'
  const distance = typeof spatial.distanceMeters === 'number' ? spatial.distanceMeters : null

  // Depth evaluation
  let depthAnalysis = 'missing_both'
  let depthsConflict = false

  if (utilityDepth === null && excavationDepth === null) {
    depthAnalysis = 'missing_both'
    reasons.push('Both utility depth and excavation depth are unknown; cannot verify vertical clearance.')
  } else if (utilityDepth === null) {
    depthAnalysis = 'missing_utility_depth'
    reasons.push('Utility underground depth is unknown; missing depth is not treated as safe.')
  } else if (excavationDepth === null) {
    depthAnalysis = 'missing_excavation_depth'
    reasons.push('Planned excavation depth is unknown; vertical clearance cannot be confirmed.')
  } else {
    const clearance = utilityDepth - excavationDepth
    if (clearance <= depthMargin) {
      depthsConflict = true
      depthAnalysis = 'conflicting'
      reasons.push(
        `Excavation depth (${excavationDepth}m) approaches or reaches utility depth (${utilityDepth}m) within the ${depthMargin}m clearance margin.`
      )
    } else {
      depthAnalysis = 'vertical_clearance'
      reasons.push(
        `Available vertical separation is ${clearance.toFixed(2)}m (excavation ${excavationDepth}m vs utility ${utilityDepth}m).`
      )
    }
  }

  // Verification status note
  if (isVerified) {
    reasons.push('Utility location is verified in municipal records.')
  } else {
    reasons.push(`Utility location is marked as "${verificationStatus}"; horizontal accuracy may vary.`)
  }

  // Spatial classification
  if (spatial.intersects) {
    reasons.unshift('Direct spatial overlap detected between excavation boundary and utility geometry.')
    if (isVerified && depthsConflict) {
      return {
        riskLevel: 'critical',
        reasons,
        depthAnalysis,
        disclaimer: CONFLICT_DISCLAIMER,
      }
    }
    if (depthAnalysis === 'vertical_clearance' && isVerified) {
      return {
        riskLevel: 'medium',
        reasons: [
          ...reasons,
          'Although vertical clearance appears sufficient on paper, direct horizontal overlap still warrants caution and field confirmation.',
        ],
        depthAnalysis,
        disclaimer: CONFLICT_DISCLAIMER,
      }
    }
    return {
      riskLevel: 'high',
      reasons,
      depthAnalysis,
      disclaimer: CONFLICT_DISCLAIMER,
    }
  }

  if (distance !== null && distance <= highProximity) {
    reasons.unshift(
      `Utility is within high-proximity distance (${distance.toFixed(2)}m <= ${highProximity}m) of the excavation boundary.`
    )
    if (!isVerified || depthAnalysis !== 'vertical_clearance' || depthsConflict) {
      return {
        riskLevel: 'high',
        reasons,
        depthAnalysis,
        disclaimer: CONFLICT_DISCLAIMER,
      }
    }
    return {
      riskLevel: 'medium',
      reasons,
      depthAnalysis,
      disclaimer: CONFLICT_DISCLAIMER,
    }
  }

  if (distance !== null && distance <= safetyBuffer) {
    reasons.unshift(
      `Utility falls within the configured safety buffer (${distance.toFixed(2)}m <= ${safetyBuffer}m).`
    )
    return {
      riskLevel: 'medium',
      reasons,
      depthAnalysis,
      disclaimer: CONFLICT_DISCLAIMER,
    }
  }

  if (distance !== null) {
    reasons.unshift(
      `Utility is nearby (${distance.toFixed(2)}m from excavation boundary) with no direct overlap based on available records.`
    )
    return {
      riskLevel: 'low',
      reasons,
      depthAnalysis,
      disclaimer: CONFLICT_DISCLAIMER,
    }
  }

  reasons.unshift('Insufficient spatial data to determine proximity reliably.')
  return {
    riskLevel: 'needs_review',
    reasons,
    depthAnalysis,
    disclaimer: CONFLICT_DISCLAIMER,
  }
}
