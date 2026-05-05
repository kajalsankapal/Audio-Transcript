import React from "react";

const TaskSelector = ({ task, setTask }) => {
  return (
    <div>
      <h3>Select Task</h3>
      <select value={task} onChange={(e) => setTask(e.target.value)}>
        <option>Full Transcript</option>
        <option>Summary</option>
        <option>Keywords</option>
      </select>
    </div>
  );
};

export default TaskSelector;