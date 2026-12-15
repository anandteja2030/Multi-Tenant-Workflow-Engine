import ConditionNode from './ConditionNode.jsx';
import EndNode from './EndNode.jsx';
import TaskNode from './TaskNode.jsx';
import TriggerNode from './TriggerNode.jsx';

export const nodeTypes = Object.freeze({
  trigger: TriggerNode,
  task: TaskNode,
  condition: ConditionNode,
  end: EndNode,
});
