require("dotenv").config();

const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const Admin = require("../models/Admin");

const [, , departmentArg, nameArg, emailArg, passwordArg] = process.argv;

const department = (departmentArg || "").trim().toUpperCase();
const name = (nameArg || "").trim();
const email = (emailArg || "").trim().toLowerCase();
const password = passwordArg || "";

const main = async () => {
  if (!department || !name || !email || !password) {
    throw new Error(
      "Usage: node scripts/upsertDepartmentAdmin.js <DEPARTMENT> <NAME> <EMAIL> <PASSWORD>"
    );
  }

  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is missing in .env");
  }

  await mongoose.connect(process.env.MONGO_URI);

  const hashedPassword = await bcrypt.hash(password, 10);
  const admin = await Admin.findOneAndUpdate(
    { email },
    {
      name,
      email,
      phone: "",
      password: hashedPassword,
      role: "DEPARTMENT_ADMIN",
      department,
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );

  console.log(
    `Department admin ready: ${admin.email} (${admin.department}) role=${admin.role}`
  );
};

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.connection.close().catch(() => {});
  });
