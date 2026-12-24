// What a user gets: phone notifications and (a hall's manager) the event
// reminders by e-mail. Both are on until the user turns them off. The e-mail
// choice is stored as emailOff: older users hold email: false, which was
// written when they were created and was never their choice, so it is not read.
const notifyChoice = (user) => ({ push: user?.notify?.push !== false, email: user?.notify?.emailOff !== true });
const storedChoice = ({ push, email }) => ({ push, emailOff: !email });

module.exports = { notifyChoice, storedChoice };
