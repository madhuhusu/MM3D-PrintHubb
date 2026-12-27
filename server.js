
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const path = require("path");
const { randomUUID } = require("crypto");
const { createClient } = require("@supabase/supabase-js");

const app = express();

app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;

// SUPABASE CONFIGURATION
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SECRET_KEY;

if (!supabaseUrl || !supabaseKey) {
    throw new Error("Supabase configuration missing in .env");
}

if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET missing in .env");
}

const supabase = createClient(supabaseUrl, supabaseKey);

// FILE UPLOAD CONFIGURATION
const storage = multer.memoryStorage();

const upload = multer({
    storage: storage,
    limits: {
        fileSize: 25 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const allowedExtensions = [
            ".glb",
            ".gltf",
            ".webp",
            ".jpg",
            ".jpeg",
            ".png"
        ];

        const extension = path.extname(file.originalname).toLowerCase();

        if (allowedExtensions.includes(extension)) {
            cb(null, true);
        } else {
            cb(new Error("Only GLB, GLTF, WEBP, JPG and PNG files are allowed."));
        }
    }
});

// HOME ROUTE
app.get("/", (req, res) => {
    res.send("Welcome to MM3D PrintHub Backend!");
});

// GET PRODUCTS
app.get("/api/products", (req, res) => {
    res.json({
        success: true,
        products: [
            {
                id: 1,
                name: "3D Printed Toys",
                price: 299
            },
            {
                id: 2,
                name: "Home Decor",
                price: 499
            },
            {
                id: 3,
                name: "3D Miniatures",
                price: 399
            }
        ]
    });
});

// ADMIN LOGIN
app.post("/api/admin/login", async (req, res) => {
    try {
        const { username, password } = req.body;

        if (!username || !password) {
            return res.status(400).json({
                success: false,
                message: "Username and password are required."
            });
        }

        if (username !== process.env.ADMIN_USERNAME) {
            return res.status(401).json({
                success: false,
                message: "Invalid username or password."
            });
        }

        const validPassword = await bcrypt.compare(
            password,
            process.env.ADMIN_PASSWORD_HASH
        );

        if (!validPassword) {
            return res.status(401).json({
                success: false,
                message: "Invalid username or password."
            });
        }

        const token = jwt.sign(
            { username: username },
            process.env.JWT_SECRET,
            { expiresIn: "2h" }
        );

        res.json({
            success: true,
            message: "Login successful!",
            token: token
        });

    } catch (error) {
        console.error("Login Error:", error);

        res.status(500).json({
            success: false,
            message: "Login failed."
        });
    }
});

// ADMIN AUTHENTICATION
function verifyAdmin(req, res, next) {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({
            success: false,
            message: "Access denied. Please login first."
        });
    }

    const token = authHeader.split(" ")[1];

    try {
        req.admin = jwt.verify(token, process.env.JWT_SECRET);
        next();

    } catch (error) {
        return res.status(401).json({
            success: false,
            message: "Invalid or expired token."
        });
    }
}

// CREATE ORDER
app.post("/api/orders", async (req, res) => {
    try {
        const {
            customer_name,
            phone,
            email,
            delivery_address,
            product_name,
            quantity,
            total_amount
        } = req.body;

        if (
            !customer_name ||
            !phone ||
            !email ||
            !delivery_address ||
            !product_name ||
            !Number.isInteger(Number(quantity)) ||
            Number(quantity) < 1 ||
            !Number.isFinite(Number(total_amount)) ||
            Number(total_amount) <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide valid order details."
            });
        }

        const { data, error } = await supabase
            .from("orders")
            .insert([{
                customer_name,
                phone,
                email,
                delivery_address,
                product_name,
                quantity: Number(quantity),
                total_amount: Number(total_amount),
                order_status: "Pending",
                payment_status: "Pending"
            }])
            .select()
            .single();

        if (error) {
            console.error("Order Error:", error);

            return res.status(500).json({
                success: false,
                message: error.message
            });
        }

        res.status(201).json({
            success: true,
            message: "Order placed successfully!",
            order: data
        });

    } catch (error) {
        console.error("Order Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to place order."
        });
    }
});

// UPDATE DEMO PAYMENT STATUS
app.put("/api/orders/:id/payment", async (req, res) => {
    try {
        const { payment_status } = req.body;

        const allowedStatuses = ["Success", "Failed"];

        if (!allowedStatuses.includes(payment_status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid payment status."
            });
        }

        const { data, error } = await supabase
            .from("orders")
            .update({ payment_status })
            .eq("id", req.params.id)
            .select()
            .single();

        if (error || !data) {
            console.error("Payment Update Error:", error);

            return res.status(404).json({
                success: false,
                message: "Order not found."
            });
        }

        res.json({
            success: true,
            message: "Demo payment status updated successfully!",
            order: data
        });

    } catch (error) {
        console.error("Payment Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to update payment status."
        });
    }
});

// CUSTOMER ORDER HISTORY
app.get("/api/my-orders/:phone", async (req, res) => {
    try {
        const phone = req.params.phone;

        if (!/^\d{10}$/.test(phone)) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid 10-digit phone number."
            });
        }

        const { data, error } = await supabase
            .from("orders")
            .select(`
                id,
                product_name,
                quantity,
                total_amount,
                order_status,
                payment_status,
                created_at
            `)
            .eq("phone", phone)
            .order("created_at", { ascending: false });

        if (error) {
            console.error("Order History Error:", error);

            return res.status(500).json({
                success: false,
                message: "Unable to load order history."
            });
        }

        return res.json({
            success: true,
            orders: data
        });

    } catch (error) {
        console.error("Order History Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to load order history."
        });
    }
});

// TRACK ORDER
app.get("/api/orders/:id", async (req, res) => {
    try {
        const { data, error } = await supabase
            .from("orders")
            .select("id, product_name, quantity, total_amount, order_status, payment_status")
            .eq("id", req.params.id)
            .single();

        if (error || !data) {
            return res.status(404).json({
                success: false,
                message: "Order not found."
            });
        }

        res.json({
            success: true,
            order: data
        });

    } catch (error) {
        console.error("Tracking Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to track order."
        });
    }
});

// GET ALL ORDERS - ADMIN
app.get("/api/admin/orders", verifyAdmin, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from("orders")
            .select("*")
            .order("id", { ascending: false });

        if (error) {
            return res.status(500).json({
                success: false,
                message: error.message
            });
        }

        res.json({
            success: true,
            orders: data
        });

    } catch (error) {
        console.error("Admin Orders Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to fetch orders."
        });
    }
});

// UPDATE ORDER STATUS - ADMIN
app.put("/api/admin/orders/:id", verifyAdmin, async (req, res) => {
    try {
        const { order_status } = req.body;

        const allowedStatuses = [
            "Pending",
            "Processing",
            "Shipped",
            "Delivered"
        ];

        if (!allowedStatuses.includes(order_status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order status."
            });
        }

        const { data, error } = await supabase
            .from("orders")
            .update({ order_status })
            .eq("id", req.params.id)
            .select()
            .single();

        if (error) {
            return res.status(500).json({
                success: false,
                message: error.message
            });
        }

        res.json({
            success: true,
            message: "Order status updated successfully!",
            order: data
        });

    } catch (error) {
        console.error("Update Status Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to update order status."
        });
    }
});

// FILE UPLOAD
app.post("/api/upload", (req, res) => {
    upload.single("file")(req, res, async (err) => {

        if (err) {
            return res.status(400).json({
                success: false,
                message: err.message
            });
        }

        try {
            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    message: "Please select a file."
                });
            }

            const extension = path.extname(req.file.originalname).toLowerCase();

            const fileName = `${randomUUID()}${extension}`;

            const { data, error } = await supabase.storage
                .from("customer-uploads")
                .upload(fileName, req.file.buffer, {
                    contentType: req.file.mimetype,
                    upsert: false
                });

            if (error) {
                console.error("Supabase Upload Error:", error);

                return res.status(500).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(201).json({
                success: true,
                message: "File uploaded successfully!",
                filePath: data.path
            });

        } catch (error) {
            console.error("Upload Error:", error);

            res.status(500).json({
                success: false,
                message: "File upload failed."
            });
        }
    });
});
// CUSTOMER CANCEL ORDER

// CUSTOMER CANCEL ORDER
app.put("/api/my-orders/:id/cancel", async (req, res) => {
    try {
        const { phone } = req.body;
        const orderId = req.params.id;

        if (!/^\d{10}$/.test(phone || "")) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid phone number."
            });
        }

        const { data, error } = await supabase
            .from("orders")
            .update({ order_status: "Cancelled" })
            .eq("id", orderId)
            .eq("phone", phone)
            .eq("order_status", "Pending")
            .select()
            .maybeSingle();

        if (error) throw error;

        if (!data) {
            return res.status(400).json({
                success: false,
                message: "Order cannot be cancelled."
            });
        }

        res.json({
            success: true,
            message: "Order cancelled successfully!",
            order: data
        });

    } catch (error) {
        console.error("Cancel Order Error:", error);
        res.status(500).json({
            success: false,
            message: "Unable to cancel order."
        });
    }
});


// UNKNOWN API ROUTES
app.use("/api", (req, res) => {
    res.status(404).json({
        success: false,
        message: "API route not found."
    });
});


// ERROR HANDLER
app.use((err, req, res, next) => {
    console.error("Server Error:", err.message);

    res.status(500).json({
        success: false,
        message: "Something went wrong."
    });
});

// START SERVER
app.listen(PORT, () => {
    console.log(`MM3D PrintHub Backend running on port ${PORT}`);
});
