# Contest Voting Web App

A modern, feature-rich contest voting web application with Paystack payment integration, built with Node.js, Express, MongoDB, and React.

## 🚀 Features

### Core Functionality
- **Contestant Registration**: Contestants can register with name, phone, email, and photograph
- **Vote Purchasing**: Users can buy votes in bulk using Paystack payment gateway
- **Real-time Voting**: Live vote counting and leaderboard updates
- **Admin Dashboard**: Comprehensive admin panel for contest management
- **Winner Showcase**: Display top performers and contest results

### Technical Features
- **Secure Authentication**: JWT-based authentication with role-based access control
- **File Upload**: Image processing and optimization for contestant photographs
- **Payment Integration**: Full Paystack payment gateway integration
- **Real-time Updates**: WebSocket support for live vote updates
- **Responsive Design**: Mobile-first, modern UI built with Tailwind CSS
- **API Security**: Rate limiting, input validation, and security headers

### Admin Features
- **Contestant Management**: Approve, reject, and manage contestant registrations
- **Vote Monitoring**: Track all voting activities and payment transactions
- **Analytics Dashboard**: Comprehensive voting and payment analytics
- **Export Functionality**: CSV export for contest data
- **Winner Management**: Manage and showcase contest winners

## 🛠️ Tech Stack

### Backend
- **Node.js** - Runtime environment
- **Express.js** - Web framework
- **MongoDB** - Database
- **Mongoose** - ODM for MongoDB
- **JWT** - Authentication
- **Multer** - File upload handling
- **Sharp** - Image processing
- **Paystack API** - Payment gateway

### Frontend
- **React 18** - UI library
- **React Router** - Client-side routing
- **React Query** - Data fetching and caching
- **Tailwind CSS** - Utility-first CSS framework
- **Framer Motion** - Animation library
- **Recharts** - Chart components
- **React Hook Form** - Form handling

### Deployment
- **PM2** - Process manager
- **Nginx** - Reverse proxy and web server
- **Let's Encrypt** - SSL certificates
- **Docker** - Containerization (optional)

## 📋 Prerequisites

- Node.js 18+ 
- MongoDB 5+
- npm or yarn
- Git

## 🚀 Quick Start

### 1. Clone the Repository
```bash
git clone <repository-url>
cd contest-voting-app
```

### 2. Install Dependencies
```bash
# Install backend dependencies
npm install

# Install frontend dependencies
cd client
npm install
cd ..
```

### 3. Environment Setup
```bash
# Copy environment template
cp .env.example .env

# Update environment variables
nano .env
```

Required environment variables:
```env
# Server Configuration
PORT=5000
NODE_ENV=development

# Database
MONGODB_URI=mongodb://localhost:27017/contest_voting

# JWT
JWT_SECRET=your_jwt_secret_key_here

# Paystack
PAYSTACK_SECRET_KEY=sk_test_your_paystack_secret_key
PAYSTACK_PUBLIC_KEY=pk_test_your_paystack_public_key
PAYSTACK_WEBHOOK_SECRET=your_webhook_secret

# Admin
ADMIN_EMAIL=admin@contestapp.com
ADMIN_PASSWORD=admin123
```

### 4. Database Setup
```bash
# Start MongoDB (if not running)
mongod

# The app will automatically create the admin user on first run
```

### 5. Start Development Servers
```bash
# Start backend server
npm run dev

# In another terminal, start frontend
cd client
npm start
```

The application will be available at:
- Frontend: http://localhost:3000
- Backend API: http://localhost:5000

## 🏗️ Project Structure

```
contest-voting-app/
├── client/                 # React frontend
│   ├── src/
│   │   ├── components/    # Reusable components
│   │   ├── contexts/      # React contexts
│   │   ├── hooks/         # Custom hooks
│   │   ├── pages/         # Page components
│   │   ├── services/      # API services
│   │   └── utils/         # Utility functions
│   ├── public/            # Static assets
│   └── package.json
├── models/                 # MongoDB models
├── routes/                 # API routes
├── middleware/             # Express middleware
├── uploads/                # File uploads
├── logs/                   # Application logs
├── server.js              # Main server file
├── package.json           # Backend dependencies
└── README.md
```

## 🔧 Configuration

### MongoDB Connection
The app supports both local MongoDB and MongoDB Atlas cloud databases. Update the `MONGODB_URI` in your `.env` file.

### Paystack Integration
1. Create a Paystack account at [paystack.com](https://paystack.com)
2. Get your API keys from the dashboard
3. Update the Paystack configuration in `.env`
4. Configure webhook URL: `https://yourdomain.com/api/payments/webhook`

### File Uploads
- Maximum file size: 5MB
- Supported formats: JPG, PNG, GIF
- Images are automatically optimized and resized
- Upload directory: `./uploads/contestants/`

## 🚀 Deployment

### VPS Deployment

#### 1. Server Setup
```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Node.js
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install PM2 globally
sudo npm install -g pm2

# Install Nginx
sudo apt install nginx -y

# Install MongoDB
sudo apt install mongodb -y
```

#### 2. Application Deployment
```bash
# Clone repository
git clone <repository-url>
cd contest-voting-app

# Make deployment script executable
chmod +x deploy.sh

# Deploy with PM2
./deploy.sh vps pm2
```

#### 3. Nginx Configuration
```bash
# Copy Nginx config
sudo cp nginx.conf /etc/nginx/sites-available/contest-voting

# Enable site
sudo ln -s /etc/nginx/sites-available/contest-voting /etc/nginx/sites-enabled/

# Test configuration
sudo nginx -t

# Restart Nginx
sudo systemctl restart nginx
```

#### 4. SSL Certificate
```bash
# Install Certbot
sudo apt install certbot python3-certbot-nginx -y

# Get SSL certificate
sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com
```

### cPanel Deployment

#### 1. Upload Files
1. Upload the entire project to your cPanel file manager
2. Place the `client/build` contents in `public_html`
3. Place the backend files in a subdirectory

#### 2. Configure Node.js App
1. Go to cPanel > Node.js Apps
2. Create a new Node.js app
3. Set the app root to your backend directory
4. Set the app URL to your domain
5. Set the startup file to `server.js`

#### 3. Environment Variables
1. In the Node.js app settings, add your environment variables
2. Make sure to set `NODE_ENV=production`

#### 4. Start Application
1. Click "Start" in the Node.js app manager
2. Your app should now be running

### Docker Deployment (Optional)

```bash
# Build and run with Docker Compose
docker-compose up -d

# Or build and run manually
docker build -t contest-voting-app .
docker run -p 5000:5000 contest-voting-app
```

## 📊 API Endpoints

### Authentication
- `POST /api/auth/register` - User registration
- `POST /api/auth/login` - User login
- `GET /api/auth/me` - Get current user
- `PUT /api/auth/profile` - Update profile

### Contestants
- `POST /api/contestants/register` - Contestant registration
- `GET /api/contestants` - Get all contestants
- `GET /api/contestants/:id` - Get contestant details
- `PUT /api/contestants/:id` - Update contestant

### Voting
- `GET /api/votes/leaderboard` - Get voting leaderboard
- `GET /api/votes/history` - Get user vote history
- `GET /api/votes/summary` - Get user voting summary

### Payments
- `POST /api/payments/initialize` - Initialize payment
- `GET /api/payments/verify/:reference` - Verify payment
- `GET /api/payments/history` - Get payment history

### Admin
- `GET /api/admin/dashboard` - Admin dashboard
- `GET /api/admin/contestants` - Manage contestants
- `GET /api/admin/analytics` - View analytics
- `GET /api/admin/winners` - Manage winners

## 🔒 Security Features

- **JWT Authentication** with secure token handling
- **Rate Limiting** to prevent abuse
- **Input Validation** using express-validator
- **CORS Protection** with configurable origins
- **Helmet.js** for security headers
- **File Upload Validation** with type and size restrictions
- **SQL Injection Protection** using Mongoose
- **XSS Protection** with proper content encoding

## 📱 Mobile Responsiveness

The application is fully responsive and optimized for:
- Mobile devices (320px+)
- Tablets (768px+)
- Desktop computers (1024px+)
- Large screens (1440px+)

## 🧪 Testing

```bash
# Run backend tests
npm test

# Run frontend tests
cd client
npm test
```

## 📈 Performance Optimization

- **Image Optimization** with Sharp
- **Database Indexing** for faster queries
- **Caching** with React Query
- **Code Splitting** for better load times
- **Gzip Compression** with Nginx
- **CDN Ready** for static assets

## 🐛 Troubleshooting

### Common Issues

#### 1. MongoDB Connection Error
```bash
# Check if MongoDB is running
sudo systemctl status mongodb

# Start MongoDB if stopped
sudo systemctl start mongodb
```

#### 2. Port Already in Use
```bash
# Find process using port 5000
sudo lsof -i :5000

# Kill the process
sudo kill -9 <PID>
```

#### 3. File Upload Issues
```bash
# Check upload directory permissions
sudo chmod 755 uploads/
sudo chown -R $USER:$USER uploads/
```

#### 4. PM2 Issues
```bash
# Check PM2 status
pm2 status

# Restart all processes
pm2 restart all

# View logs
pm2 logs
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

For support and questions:
- Create an issue in the GitHub repository
- Contact: support@contestapp.com
- Documentation: [docs.contestapp.com](https://docs.contestapp.com)

## 🙏 Acknowledgments

- [Paystack](https://paystack.com) for payment gateway
- [Tailwind CSS](https://tailwindcss.com) for styling
- [React](https://reactjs.org) for the frontend framework
- [Express.js](https://expressjs.com) for the backend framework

---

**Made with ❤️ for the contest community**