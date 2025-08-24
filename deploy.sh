#!/bin/bash

# Contest Voting App Deployment Script
# This script automates the deployment process for both VPS and cPanel environments

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
APP_NAME="contest-voting-app"
NODE_VERSION="18"
PM2_CONFIG="ecosystem.config.js"

# Function to print colored output
print_status() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Function to check if command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Function to check Node.js version
check_node_version() {
    if command_exists node; then
        NODE_MAJOR_VERSION=$(node -v | cut -d. -f1 | tr -d 'v')
        if [ "$NODE_MAJOR_VERSION" -ge "$NODE_VERSION" ]; then
            print_success "Node.js version $(node -v) is compatible"
        else
            print_error "Node.js version $(node -v) is too old. Please install Node.js $NODE_VERSION or higher"
            exit 1
        fi
    else
        print_error "Node.js is not installed. Please install Node.js $NODE_VERSION or higher"
        exit 1
    fi
}

# Function to install dependencies
install_dependencies() {
    print_status "Installing dependencies..."
    
    if [ -f "package.json" ]; then
        npm install --production
        print_success "Dependencies installed successfully"
    else
        print_error "package.json not found"
        exit 1
    fi
}

# Function to build client
build_client() {
    print_status "Building client application..."
    
    if [ -d "client" ]; then
        cd client
        npm install
        npm run build
        cd ..
        print_success "Client built successfully"
    else
        print_warning "Client directory not found, skipping build"
    fi
}

# Function to create necessary directories
create_directories() {
    print_status "Creating necessary directories..."
    
    mkdir -p logs
    mkdir -p uploads/contestants
    mkdir -p client/build
    
    print_success "Directories created successfully"
}

# Function to set up environment
setup_environment() {
    print_status "Setting up environment..."
    
    if [ ! -f ".env" ]; then
        if [ -f ".env.example" ]; then
            cp .env.example .env
            print_warning "Please update .env file with your configuration"
        else
            print_error ".env.example not found"
            exit 1
        fi
    fi
    
    print_success "Environment setup completed"
}

# Function to start with PM2
start_with_pm2() {
    print_status "Starting application with PM2..."
    
    if command_exists pm2; then
        pm2 start $PM2_CONFIG --env production
        pm2 save
        pm2 startup
        print_success "Application started with PM2"
    else
        print_error "PM2 is not installed. Please install PM2 first: npm install -g pm2"
        exit 1
    fi
}

# Function to start with Node directly
start_with_node() {
    print_status "Starting application with Node.js..."
    
    NODE_ENV=production node server.js &
    echo $! > app.pid
    print_success "Application started with PID $(cat app.pid)"
}

# Function to deploy on VPS
deploy_vps() {
    print_status "Deploying on VPS..."
    
    check_node_version
    create_directories
    setup_environment
    install_dependencies
    build_client
    
    if [ "$1" = "pm2" ]; then
        start_with_pm2
    else
        start_with_node
    fi
    
    print_success "VPS deployment completed successfully!"
}

# Function to deploy on cPanel
deploy_cpanel() {
    print_status "Deploying on cPanel..."
    
    # cPanel specific deployment
    if [ -d "public_html" ]; then
        print_status "Copying built files to public_html..."
        cp -r client/build/* public_html/
        print_success "Files copied to public_html"
    else
        print_warning "public_html directory not found. Please create it or specify the correct path"
    fi
    
    print_success "cPanel deployment completed successfully!"
}

# Function to show usage
show_usage() {
    echo "Usage: $0 [OPTIONS]"
    echo ""
    echo "Options:"
    echo "  vps [pm2|node]    Deploy on VPS (with PM2 or Node.js)"
    echo "  cpanel            Deploy on cPanel"
    echo "  install           Install dependencies only"
    echo "  build             Build client only"
    echo "  start             Start the application"
    echo "  stop              Stop the application"
    echo "  restart           Restart the application"
    echo "  status            Show application status"
    echo "  logs              Show application logs"
    echo "  help              Show this help message"
    echo ""
    echo "Examples:"
    echo "  $0 vps pm2        Deploy on VPS with PM2"
    echo "  $0 vps node       Deploy on VPS with Node.js"
    echo "  $0 cpanel         Deploy on cPanel"
}

# Function to manage PM2 processes
manage_pm2() {
    case "$1" in
        "start")
            if command_exists pm2; then
                pm2 start $PM2_CONFIG --env production
                print_success "Application started"
            else
                print_error "PM2 not found"
            fi
            ;;
        "stop")
            if command_exists pm2; then
                pm2 stop $APP_NAME
                print_success "Application stopped"
            else
                print_error "PM2 not found"
            fi
            ;;
        "restart")
            if command_exists pm2; then
                pm2 restart $APP_NAME
                print_success "Application restarted"
            else
                print_error "PM2 not found"
            fi
            ;;
        "status")
            if command_exists pm2; then
                pm2 status
            else
                print_error "PM2 not found"
            fi
            ;;
        "logs")
            if command_exists pm2; then
                pm2 logs $APP_NAME
            else
                print_error "PM2 not found"
            fi
            ;;
        *)
            print_error "Invalid PM2 command: $1"
            ;;
    esac
}

# Main script logic
case "$1" in
    "vps")
        if [ "$2" = "pm2" ] || [ "$2" = "node" ]; then
            deploy_vps "$2"
        else
            print_error "Please specify deployment method: pm2 or node"
            show_usage
            exit 1
        fi
        ;;
    "cpanel")
        deploy_cpanel
        ;;
    "install")
        install_dependencies
        ;;
    "build")
        build_client
        ;;
    "start"|"stop"|"restart"|"status"|"logs")
        manage_pm2 "$1"
        ;;
    "help"|"--help"|"-h")
        show_usage
        ;;
    "")
        print_error "No command specified"
        show_usage
        exit 1
        ;;
    *)
        print_error "Unknown command: $1"
        show_usage
        exit 1
        ;;
esac