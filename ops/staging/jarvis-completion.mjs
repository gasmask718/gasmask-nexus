// Readbacks are supplied by authenticated provider adapters, separately from the register.
export function summarizeAssignment(assignment, readbacks = []) {
  const mandatory = assignment.requirements.filter(requirement => requirement.mandatory !== false);
  const remaining = mandatory.filter(requirement => !readbacks.some(readback =>
    readback.assignmentId === assignment.id &&
    readback.requirementId === requirement.id &&
    readback.provider === requirement.execution?.provider &&
    readback.independentlyRead === true &&
    readback.status === "passed" &&
    typeof readback.observedAt === "string" &&
    Number.isFinite(Date.parse(readback.observedAt)) &&
    typeof readback.receiptId === "string" &&
    readback.receiptId.length > 0 &&
    readback.receiptId === requirement.evidence?.id &&
    requirement.execution?.expectedChecks?.length > 0 &&
    requirement.execution.expectedChecks.every(check => readback.checks?.[check] === true)
  )).map(({ id }) => id);
  return {
    verified: mandatory.length - remaining.length,
    mandatory: mandatory.length,
    complete: mandatory.length > 0 && remaining.length === 0,
    remaining,
  };
}
