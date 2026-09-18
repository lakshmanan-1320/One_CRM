const app = require('./app');
const { port } = require('../config/env');

app.listen(port, () => console.log(`One CRM backend running on http://localhost:${port}`));
