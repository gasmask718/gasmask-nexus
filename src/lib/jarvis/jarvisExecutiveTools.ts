// The signed-in Dynasty OS application supplies the owner-session RPC transport.
type ExecutiveRpc = (
  name: string,
  args: Record<string, string>,
) => Promise<{ data: unknown; error: unknown }>;

const taskIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createJarvisExecutiveTools(rpc: ExecutiveRpc) {
  async function call(name: string, args: Record<string, string> = {}) {
    try {
      const { data, error } = await rpc(name, args);
      if (error || data == null) return JSON.stringify({ status: "unavailable" });
      return JSON.stringify(data);
    } catch {
      return JSON.stringify({ status: "unavailable" });
    }
  }

  const requestId = crypto.randomUUID();

  return {
    get_department_status: () => call("jarvis_get_department_status"),
    create_employee_task: () => call("jarvis_create_employee_task", {
      p_task_type: "supplier_verification",
      p_subject: "panda_outstanding_quotation",
      p_request_id: requestId,
    }),
    get_task_result: (parameters: unknown) => {
      const taskId = parameters && typeof parameters === "object" && "task_id" in parameters
        ? parameters.task_id
        : undefined;
      if (typeof taskId !== "string" || !taskIdPattern.test(taskId)) {
        return Promise.resolve(JSON.stringify({ status: "invalid_task_id" }));
      }
      return call("jarvis_get_task_result", { p_task_id: taskId });
    },
  };
}