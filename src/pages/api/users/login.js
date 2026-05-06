import { getUserByEmailAndRole, verifyPassword } from "../../../utils/auth.js";
import { connectToDB } from "../../../lib/mongodb.js";
import { signAccessToken, signRefreshToken } from "../../../lib/jwtlib.ts";
import User from "../../../models/User.js";

await connectToDB();

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ message: "Method not allowed" });
  }

  const { email, password, role = "patient", remember } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required." });
  }

  try {
    console.log("Login request body:", { email, role, remember });

    // Fetch user by email and role (admin, user, doctor, staff)
    const user = await getUserByEmailAndRole(email, role);

    if (!user) {
      console.log("User not found for email:", email, "and role:", role);
      return res.status(401).json({ message: "Invalid email or password." });
    }

    // Verify password
    const isValid = await verifyPassword(password, user.password);

    if (!isValid) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    const { password: _, ...userData } = user;
    const accessToken = signAccessToken({ id: user._id, role: user.role });
    const refreshToken = signRefreshToken({ id: user._id, role: user.role });

    let Model;
    if (user.role === "doctor") {
      Model = (await import("../../../models/Doctor.js")).default;
    } else if (user.role === "staff") {
      Model = require("../../../models/Staffs.js"); // CommonJS export
    } else if (user.role === "admin") {
      Model = require("../../../models/Admin.js"); // CommonJS export
    } else {
      Model = User;
    }
    if (
      typeof Model.updateOne !== "function" &&
      Model.default &&
      typeof Model.default.updateOne === "function"
    ) {
      Model = Model.default;
    }
    await Model.updateOne({ _id: user._id }, { refreshToken });

    const cookieOptions = [
      `accessToken=${accessToken}; HttpOnly; Path=/; Max-Age=3600; SameSite=Lax`,
      `refreshToken=${refreshToken}; HttpOnly; Path=/; SameSite=Lax${remember ? "; Max-Age=604800" : ""}`,
    ];

    res.setHeader("Set-Cookie", cookieOptions);

    return res.status(200).json(userData);
  } catch (error) {
    console.log("Login error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}
