// Test helper: the one hall that route tests written before halls work in.
// memoryUsers puts every non-root row it is given in this hall, as a manager.
const { memoryHalls } = require("./memoryHalls");

const TEST_HALL = "f".repeat(24);
const testHalls = () => memoryHalls([{ _id: TEST_HALL, name: "אולם בדיקה" }]);

module.exports = { TEST_HALL, testHalls };
