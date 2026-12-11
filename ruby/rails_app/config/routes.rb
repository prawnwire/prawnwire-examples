# frozen_string_literal: true

Rails.application.routes.draw do
  post '/send', to: 'emails#create'
  post '/webhooks/prawnwire', to: 'webhooks#create'
end
