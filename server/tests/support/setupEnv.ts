// Tests never talk to a database: make sure no connection string leaks in from the shell.
delete process.env.MONGODB_URI;
delete process.env.MONGODB_DB;
