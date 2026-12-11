export const schema = gql`
  type Query {
    health: String! @skipAuth
  }
`
