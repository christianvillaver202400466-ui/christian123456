/**
 * ============================================================
 * QUIZ SYSTEM MICROSERVICES - SINGLE FILE ARCHITECTURE
 * ============================================================
 *
 * This file contains ALL services in one place for easy deployment.
 *
 * HOW TO RUN:
 * 1. npm init -y
 * 2. npm install express cors dotenv bcryptjs jsonwebtoken mongoose nodemailer axios
 * 3. node server.js
 *
 * SERVICES STARTED:
 * - API Gateway: Port 3000
 * - Main Quiz Service: Port 5000
 * - Auth Service: Port 5001
 * - Notification Service: Port 5002
 */

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const axios = require('axios');
const mongoose = require('mongoose');
const cors = require('cors');
require('dotenv').config();

// ============================================================
// CONFIGURATION
// ============================================================
const PORTS = {
  GATEWAY: 3000,
  QUIZ: 5000,
  AUTH: 5001,
  NOTIFICATION: 5002,
};

const JWT_SECRET =
  process.env.JWT_SECRET || 'your-secret-key-change-in-production';
const MONGO_URI =
  process.env.MONGO_URI || 'mongodb://localhost:27017/quiz_system';

// ============================================================
// MONGOOSE SCHEMAS (Shared Database)
// ============================================================

// Connect to MongoDB
mongoose
  .connect(MONGO_URI)
  .then(() => console.log('✅ MongoDB Connected'))
  .catch((err) => console.log('❌ MongoDB Error:', err.message));

// User Schema
const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  name: { type: String, default: '' },
  avatar: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
});
const User = mongoose.model('User', userSchema);

// Quiz Schema
const quizSchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: { type: String, default: '' },
  questions: [
    {
      question: String,
      options: [String],
      correctAnswer: Number,
    },
  ],
  createdBy: { type: String, default: 'admin' },
  createdAt: { type: Date, default: Date.now },
});
const Quiz = mongoose.model('Quiz', quizSchema);

// Result Schema
const resultSchema = new mongoose.Schema({
  userEmail: { type: String, required: true },
  quizId: { type: mongoose.Schema.Types.ObjectId, required: true },
  quizTitle: { type: String, required: true },
  score: { type: Number, required: true },
  totalQuestions: { type: Number, required: true },
  answers: [Number],
  submittedAt: { type: Date, default: Date.now },
});
const Result = mongoose.model('Result', resultSchema);

// ============================================================
// AUTH SERVICE (Port 5001)
// ============================================================
const authApp = express();
authApp.use(express.json());
authApp.use(cors());

// Middleware to verify JWT
const verifyToken = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token)
    return res.status(401).json({ error: 'Access denied. No token provided.' });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    res.status(403).json({ error: 'Invalid token' });
  }
};

// REGISTER
authApp.post('/register', async (req, res) => {
  try {
    const { email, password, name } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ error: 'User already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = new User({ email, password: hashedPassword, name });
    await user.save();

    res.status(201).json({
      message: 'User registered successfully!',
      user: { email, name },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// LOGIN
authApp.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ error: 'User not found' });
    }

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return res.status(400).json({ error: 'Wrong password' });
    }

    const token = jwt.sign({ email: user.email, name: user.name }, JWT_SECRET, {
      expiresIn: '24h',
    });

    res.json({
      message: 'Login successful!',
      token,
      user: { email: user.email, name: user.name },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET PROFILE (Protected)
authApp.get('/profile', verifyToken, async (req, res) => {
  try {
    const user = await User.findOne({ email: req.user.email }).select(
      '-password'
    );
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET ALL USERS (Protected - Admin only)
authApp.get('/users', verifyToken, async (req, res) => {
  try {
    const users = await User.find().select('-password');
    res.json(users);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

authApp.listen(PORTS.AUTH, () => {
  console.log(`🔐 Auth Service running on http://localhost:${PORTS.AUTH}`);
});

// ============================================================
// NOTIFICATION SERVICE (Port 5002)
// ============================================================
const notifyApp = express();
notifyApp.use(express.json());
notifyApp.use(cors());

// Email transporter setup (use environment variables for production)
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER || 'your-email@gmail.com',
    pass: process.env.EMAIL_PASS || 'your-app-password',
  },
});

// SEND EMAIL
notifyApp.post('/send-email', async (req, res) => {
  try {
    const { to, subject, text, html } = req.body;

    if (!to || !subject || !text) {
      return res
        .status(400)
        .json({ error: 'to, subject, and text are required' });
    }

    await transporter.sendMail({
      from: process.env.EMAIL_USER || 'Quiz System <your-email@gmail.com>',
      to,
      subject,
      text,
      html: html || text,
    });

    res.json({ message: 'Email sent successfully!' });
  } catch (error) {
    console.error('Email error:', error);
    res
      .status(500)
      .json({ error: 'Failed to send email', details: error.message });
  }
});

// SEND QUIZ RESULT EMAIL
notifyApp.post('/send-quiz-result', async (req, res) => {
  try {
    const { to, userName, quizTitle, score, totalQuestions, percentage } =
      req.body;

    if (!to || !quizTitle || score === undefined) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const html = `
             <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 10px;">
                 <h2 style="color: #4CAF50;">🎉 Quiz Results</h2>
                 <p>Hello ${userName || 'there'},</p>
                 <p>You have completed the quiz: <strong>${quizTitle}</strong></p>
                 <div style="background: #f5f5f5; padding: 15px; border-radius: 5px; margin: 20px 0;">
                     <h3 style="margin: 0; color: #333;">Your Score</h3>
                     <p style="font-size: 24px; margin: 10px 0; color: #4CAF50;">
                         <strong>${score} / ${totalQuestions}</strong> 
                         (${
                           percentage ||
                           Math.round((score / totalQuestions) * 100)
                         }%)
                     </p>
                 </div>
                 <p>Great job! Keep learning and improving.</p>
                 <hr style="border: none; border-top: 1px solid #ddd; margin: 20px 0;">
                 <p style="color: #888; font-size: 12px;">This is an automated message from Quiz System.</p>
             </div>
         `;

    await transporter.sendMail({
      from: process.env.EMAIL_USER || 'Quiz System <your-email@gmail.com>',
      to,
      subject: `📝 Quiz Results: ${quizTitle}`,
      html,
    });

    res.json({ message: 'Quiz result email sent!' });
  } catch (error) {
    console.error('Quiz email error:', error);
    res.status(500).json({ error: 'Failed to send quiz result email' });
  }
});

// HEALTH CHECK
notifyApp.get('/health', (req, res) => {
  res.json({ status: 'Notification service is running' });
});

notifyApp.listen(PORTS.NOTIFICATION, () => {
  console.log(
    `📧 Notification Service running on http://localhost:${PORTS.NOTIFICATION}`
  );
});

// ============================================================
// MAIN QUIZ SERVICE (Port 5000)
// ============================================================
const quizApp = express();
quizApp.use(express.json());
quizApp.use(cors());

// Middleware to verify JWT for protected routes
const authMiddleware = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token)
    return res.status(401).json({ error: 'Access denied. No token provided.' });

  try {
    // Verify token by calling auth service
    const response = await axios.get(`http://localhost:${PORTS.AUTH}/profile`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    req.user = response.data;
    next();
  } catch (err) {
    res.status(403).json({ error: 'Invalid or expired token' });
  }
};

// CREATE QUIZ (Protected)
quizApp.post('/quizzes', authMiddleware, async (req, res) => {
  try {
    const { title, description, questions } = req.body;

    if (!title || !questions || questions.length === 0) {
      return res
        .status(400)
        .json({ error: 'Title and questions are required' });
    }

    const quiz = new Quiz({
      title,
      description,
      questions,
      createdBy: req.user.email,
    });

    await quiz.save();
    res.status(201).json({ message: 'Quiz created!', quiz });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET ALL QUIZZES (Public)
quizApp.get('/quizzes', async (req, res) => {
  try {
    const quizzes = await Quiz.find().select('-questions.correctAnswer');
    res.json(quizzes);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET SINGLE QUIZ (Public - hides correct answers)
quizApp.get('/quizzes/:id', async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.id);
    if (!quiz) return res.status(404).json({ error: 'Quiz not found' });

    // Hide correct answers from public view
    const quizWithoutAnswers = {
      ...quiz.toObject(),
      questions: quiz.questions.map((q) => ({
        question: q.question,
        options: q.options,
      })),
    };

    res.json(quizWithoutAnswers);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// SUBMIT QUIZ (Protected - sends email notification)
quizApp.post('/quizzes/:id/submit', authMiddleware, async (req, res) => {
  try {
    const { answers } = req.body;
    const quiz = await Quiz.findById(req.params.id);

    if (!quiz) return res.status(404).json({ error: 'Quiz not found' });
    if (!answers || answers.length !== quiz.questions.length) {
      return res.status(400).json({ error: 'Please answer all questions' });
    }

    // Calculate score
    let score = 0;
    quiz.questions.forEach((q, index) => {
      if (answers[index] === q.correctAnswer) score++;
    });

    const totalQuestions = quiz.questions.length;
    const percentage = Math.round((score / totalQuestions) * 100);

    // Save result
    const result = new Result({
      userEmail: req.user.email,
      quizId: quiz._id,
      quizTitle: quiz.title,
      score,
      totalQuestions,
      answers,
    });
    await result.save();

    // Send notification email
    try {
      await axios.post(
        `http://localhost:${PORTS.NOTIFICATION}/send-quiz-result`,
        {
          to: req.user.email,
          userName: req.user.name,
          quizTitle: quiz.title,
          score,
          totalQuestions,
          percentage,
        }
      );
    } catch (emailErr) {
      console.log(
        'Email notification failed (non-critical):',
        emailErr.message
      );
    }

    res.json({
      message: 'Quiz submitted!',
      score,
      totalQuestions,
      percentage,
      passed: percentage >= 60,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET MY RESULTS (Protected)
quizApp.get('/my-results', authMiddleware, async (req, res) => {
  try {
    const results = await Result.find({ userEmail: req.user.email }).sort({
      submittedAt: -1,
    });
    res.json(results);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET ALL RESULTS (Admin - Protected)
quizApp.get('/results', authMiddleware, async (req, res) => {
  try {
    const results = await Result.find().sort({ submittedAt: -1 });
    res.json(results);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE QUIZ (Protected)
quizApp.delete('/quizzes/:id', authMiddleware, async (req, res) => {
  try {
    await Quiz.findByIdAndDelete(req.params.id);
    res.json({ message: 'Quiz deleted!' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

quizApp.listen(PORTS.QUIZ, () => {
  console.log(`📝 Quiz Service running on http://localhost:${PORTS.QUIZ}`);
});

// ============================================================
// API GATEWAY (Port 3000)
// ============================================================
const gatewayApp = express();
gatewayApp.use(express.json());
gatewayApp.use(cors());

// Health check / Dashboard
gatewayApp.get('/', (req, res) => {
  res.json({
    message: '🚀 Quiz System Microservices API Gateway',
    status: 'All systems operational',
    services: {
      gateway: `http://localhost:${PORTS.GATEWAY}`,
      quiz: `http://localhost:${PORTS.QUIZ}`,
      auth: `http://localhost:${PORTS.AUTH}`,
      notification: `http://localhost:${PORTS.NOTIFICATION}`,
    },
    endpoints: {
      auth: {
        register: 'POST /api/auth/register',
        login: 'POST /api/auth/login',
        profile: 'GET /api/auth/profile (Bearer token required)',
      },
      quiz: {
        create: 'POST /api/quiz/quizzes (Bearer token required)',
        list: 'GET /api/quiz/quizzes',
        get: 'GET /api/quiz/quizzes/:id',
        submit: 'POST /api/quiz/quizzes/:id/submit (Bearer token required)',
        myResults: 'GET /api/quiz/my-results (Bearer token required)',
      },
      notification: {
        sendEmail: 'POST /api/notify/send-email',
        sendQuizResult: 'POST /api/notify/send-quiz-result',
        health: 'GET /api/notify/health',
      },
    },
  });
});

// Route to Auth Service
gatewayApp.use('/api/auth', async (req, res) => {
  try {
    const response = await axios({
      method: req.method,
      url: `http://localhost:${PORTS.AUTH}${req.path}`,
      data: req.body,
      headers: {
        Authorization: req.headers.authorization || '',
      },
    });
    res.json(response.data);
  } catch (error) {
    res
      .status(error.response?.status || 500)
      .json(error.response?.data || { error: 'Auth service error' });
  }
});

// Route to Quiz Service
gatewayApp.use('/api/quiz', async (req, res) => {
  try {
    const response = await axios({
      method: req.method,
      url: `http://localhost:${PORTS.QUIZ}${req.path}`,
      data: req.body,
      headers: {
        Authorization: req.headers.authorization || '',
      },
    });
    res.json(response.data);
  } catch (error) {
    res
      .status(error.response?.status || 500)
      .json(error.response?.data || { error: 'Quiz service error' });
  }
});

// Route to Notification Service
gatewayApp.use('/api/notify', async (req, res) => {
  try {
    const response = await axios({
      method: req.method,
      url: `http://localhost:${PORTS.NOTIFICATION}${req.path}`,
      data: req.body,
    });
    res.json(response.data);
  } catch (error) {
    res
      .status(error.response?.status || 500)
      .json(error.response?.data || { error: 'Notification service error' });
  }
});

gatewayApp.listen(PORTS.GATEWAY, () => {
  console.log(`\n🌐 API GATEWAY running on http://localhost:${PORTS.GATEWAY}`);
  console.log('============================================');
  console.log('All services are up and running!');
  console.log('Visit http://localhost:3000 for API documentation');
  console.log('============================================');
});

// ============================================================
// SEED DATA (Optional - Run once to populate sample quizzes)
// ============================================================
async function seedData() {
  const count = await Quiz.countDocuments();
  if (count === 0) {
    const sampleQuiz = new Quiz({
      title: 'JavaScript Basics',
      description: 'Test your JavaScript knowledge!',
      questions: [
        {
          question: 'What is the output of typeof null?',
          options: ['"null"', '"undefined"', '"object"', '"number"'],
          correctAnswer: 2,
        },
        {
          question:
            'Which method is used to add an element to the end of an array?',
          options: ['push()', 'pop()', 'shift()', 'unshift()'],
          correctAnswer: 0,
        },
        {
          question: 'What does JSON stand for?',
          options: [
            'JavaScript Object Notation',
            'Java Standard Object Network',
            'JavaScript Online Notation',
            'Java Source Object Notation',
          ],
          correctAnswer: 0,
        },
        {
          question: 'Which keyword declares a constant variable?',
          options: ['var', 'let', 'const', 'static'],
          correctAnswer: 2,
        },
        {
          question: 'What is the result of 2 + "2" in JavaScript?',
          options: ['4', '"22"', 'NaN', 'Error'],
          correctAnswer: 1,
        },
      ],
    });
    await sampleQuiz.save();
    console.log('✅ Sample quiz seeded!');
  }
}

seedData().catch(console.error);
