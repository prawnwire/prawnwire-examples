<?php

use App\Http\Controllers\EmailController;
use Illuminate\Support\Facades\Route;

// POST /send sends a Mailable through the prawnwire mail transport.
// POST /prawnwire/webhook is registered by the prawnwire-laravel package. It refuses a bad signature with a 403 and
// fires the events that app/Listeners listens for.
Route::post('/send', [EmailController::class, 'send']);
