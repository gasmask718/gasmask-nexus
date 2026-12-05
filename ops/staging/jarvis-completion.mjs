export function summarizeAssignment(assignment) {
  const mandatory = assignment.requirements.filter(requirement => requirement.mandatory !== false);
  const verified = mandatory.filter(({ evidence }) =>
    typeof evidence?.id === "string" && evidence.id.trim() &&
    typeof evidence?.proof === "string" && evidence.proof.trim()
  );
  return {
    verified: verified.length,
    mandatory: mandatory.length,
    complete: mandatory.length > 0 && verified.length === mandatory.length,
    remaining: mandatory.filter(requirement => !verified.includes(requirement)).map(({ id }) => id),
  };
}
