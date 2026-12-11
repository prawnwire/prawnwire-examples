<?php

namespace App\Http\Controllers;

use App\Mail\NoteMail;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Validator;
use Prawnwire\Exceptions\PrawnwireException;
use Symfony\Component\Mailer\Exception\TransportException;

class EmailController extends Controller
{
    public function send(Request $request): JsonResponse
    {
        $validator = Validator::make($request->json()->all(), [
            'to' => ['required', 'string', 'max:254', 'email:rfc'],
            'subject' => ['required', 'string', 'max:200', 'regex:/^[^\r\n]+$/'],
            'message' => ['required', 'string', 'max:5000'],
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => 'invalid_request', 'fields' => $validator->errors()], 422);
        }
        $data = $validator->validated();

        try {
            $sent = Mail::to($data['to'])->send(new NoteMail($data['subject'], $data['message']));
        } catch (TransportException $exception) {
            $cause = $exception->getPrevious();
            // Log what happened, never the message or the key, and tell the client nothing about the API's answer.
            Log::error('send failed', $cause instanceof PrawnwireException ? ['status' => $cause->status, 'code' => $cause->errorCode] : []);

            return response()->json(['error' => 'send_failed'], 502);
        }

        return response()->json(['id' => $sent?->getSymfonySentMessage()->getMessageId()], 202);
    }
}
