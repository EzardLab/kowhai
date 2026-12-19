import { Tag } from "./Tag";

export interface AgentReasonProps {
  readonly children: string;
  readonly testId?: string;
}

export function AgentReason({ children, testId }: AgentReasonProps) {
  return (
    <p className="k-agent-reason">
      <Tag tone="agent">AI</Tag>
      <span data-testid={testId}>{children}</span>
    </p>
  );
}
